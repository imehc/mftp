use super::{panels, platform, AppHandle, AppResult, Mutex, WebviewWindow, LABEL, PENDING_LABEL};
use std::time::Duration;
use tauri::{Emitter, Manager};

pub(super) static RESULT: Popup = Popup::new(LABEL);
pub(super) static PENDING: Popup = Popup::new(PENDING_LABEL);

// The WebView normally acknowledges after its 150 ms fade. Keep a deadline on the
// native side because a suspended WebView may never paint or send that acknowledgement.
const EXIT_TIMEOUT: Duration = Duration::from_millis(250);

enum Icon {
    Hidden,
    Visible(String),
    Exiting(String),
}

impl Icon {
    fn begin_exit(&mut self) -> Option<String> {
        let Self::Visible(id) = self else {
            return None;
        };
        let ticket = std::mem::take(id);
        *self = Self::Exiting(ticket.clone());
        Some(ticket)
    }

    fn finish_exit(&mut self, id: &str) -> bool {
        if !matches!(self, Self::Exiting(ticket) if ticket == id) {
            return false;
        }
        *self = Self::Hidden;
        true
    }
}

// All native window operations are serialized on the UI thread. Only a shown
// compact frame may outlive its candidate, and it keeps no selected text.
pub(super) struct Popup {
    label: &'static str,
    icon: Mutex<Icon>,
}

impl Popup {
    const fn new(label: &'static str) -> Self {
        Self {
            label,
            icon: Mutex::new(Icon::Hidden),
        }
    }

    pub(super) fn present(
        &self,
        window: &WebviewWindow,
        id: String,
        expanded: bool,
        height: u32,
    ) -> AppResult<()> {
        let app = window.app_handle();
        if let Err(error) = panels::mouse_passthrough(app, self.label, false)
            .and_then(|()| platform::present(window, expanded, height))
        {
            self.hide(app);
            return Err(error);
        }
        *self.icon.lock() = if expanded {
            Icon::Hidden
        } else {
            Icon::Visible(id)
        };
        Ok(())
    }

    pub(super) fn hide(&self, app: &AppHandle) {
        *self.icon.lock() = Icon::Hidden;
        panels::hide(app, self.label);
    }

    pub(super) fn finish_exit(&self, app: &AppHandle, id: &str) -> bool {
        if !self.icon.lock().finish_exit(id) {
            return false;
        }
        panels::hide(app, self.label);
        true
    }

    pub(super) fn dismiss(&'static self, app: &AppHandle) {
        let ticket = self.icon.lock().begin_exit();
        match ticket {
            Some(id) if panels::mouse_passthrough(app, self.label, true).is_ok() => {
                let target = app.clone();
                tauri::async_runtime::spawn(after_exit_deadline(move || {
                    let app = target.clone();
                    let _ = target.run_on_main_thread(move || {
                        if self.finish_exit(&app, &id) {
                            // A WebView that missed the original event can release its animation.
                            let _ = app.emit_to(self.label, "selection://changed", ());
                        }
                    });
                }));
            }
            _ => self.hide(app),
        }
        if app.emit_to(self.label, "selection://changed", ()).is_err() {
            self.hide(app);
        }
    }
}

async fn after_exit_deadline(finish: impl FnOnce()) {
    tokio::time::sleep(EXIT_TIMEOUT).await;
    finish();
}

#[cfg(test)]
#[path = "presentation_tests.rs"]
mod tests;
