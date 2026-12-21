use super::state::{new_candidate, Dismissed, OfferOutcome, SelectionState, SelectionTarget};
use super::{
    SelectionAction, SelectionCandidate, SelectionPositionMode, SelectionSource, SelectionStatus,
};
use crate::{
    app::services::AppServices,
    error::{AppError, AppResult, CustomErrorCode},
};
use parking_lot::Mutex;
use std::sync::OnceLock;
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};

#[cfg(target_os = "macos")]
mod panels;
#[cfg(windows)]
#[path = "native/windows_panels.rs"]
mod panels;
#[cfg(target_os = "macos")]
#[path = "native/macos.rs"]
mod platform;
#[cfg(windows)]
#[path = "native/windows.rs"]
pub(super) mod platform;
mod presentation;
#[cfg(target_os = "macos")]
pub(crate) use platform::reset_permission;
pub(crate) use platform::{enabled, reset, status, stop};
use presentation::{PENDING, RESULT};

pub(crate) const LABEL: &str = "translation-selection";
pub(crate) const PENDING_LABEL: &str = "translation-selection-pending";
static APP: OnceLock<AppHandle> = OnceLock::new();
static SELECTION: Mutex<SelectionState> = Mutex::new(SelectionState::new());

pub(crate) fn install(app: &AppHandle) {
    if APP.set(app.clone()).is_ok() {
        platform::install(app);
    }
}
pub(super) async fn on_main<T: Send + 'static>(
    app: &AppHandle,
    work: impl FnOnce() -> AppResult<T> + Send + 'static,
) -> AppResult<T> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.run_on_main_thread(move || {
        let _ = tx.send(work());
    })?;
    rx.await.map_err(|_| {
        AppError::external("selection:closed", "Selection window event loop stopped")
    })?
}

fn invalid() -> AppError {
    AppError::custom(CustomErrorCode::TranslationInputInvalid)
}

pub(super) fn current(window: &WebviewWindow) -> AppResult<Option<SelectionCandidate>> {
    let target = match window.label() {
        "main" => SelectionTarget::Main,
        LABEL => SelectionTarget::Panel,
        PENDING_LABEL => SelectionTarget::Pending,
        _ => return Err(invalid()),
    };
    Ok(SELECTION.lock().snapshot(target))
}

// Cancel and admission both take the selection lock before the translation lock.
pub(crate) fn with_current<T>(
    id: Option<&str>,
    text: &str,
    start: impl FnOnce() -> AppResult<T>,
) -> AppResult<T> {
    let selection = SELECTION.lock();
    if !selection.accepts_translation(id, text) {
        return Err(AppError::custom(CustomErrorCode::TranslationCancelled));
    }
    start()
}

fn dismiss_pending(app: &AppHandle) {
    if SELECTION.lock().dismiss_pending() {
        PENDING.dismiss(app);
    }
}

fn hide_pending(app: &AppHandle) {
    PENDING.hide(app);
    let _ = app.emit_to(PENDING_LABEL, "selection://changed", ());
}

fn cancel_translation(app: &AppHandle) -> Option<String> {
    app.try_state::<AppServices>()
        .and_then(|state| state.translation.cancel_owner(LABEL))
}

fn invalidate(app: &AppHandle) -> Dismissed {
    SELECTION.lock().dismiss(|| {
        cancel_translation(app);
    })
}

fn dismiss(app: &AppHandle) {
    let dismissed = invalidate(app);
    if dismissed.pending {
        PENDING.dismiss(app);
    }
    match dismissed.current {
        Some(SelectionTarget::Panel) => RESULT.dismiss(app),
        Some(SelectionTarget::Main) => {
            let _ = app.emit_to("main", "selection://changed", ());
        }
        _ => {}
    }
}

fn dismiss_immediately(app: &AppHandle) {
    let dismissed = invalidate(app);
    // A timeout can still be pending even when the business state is already empty.
    RESULT.hide(app);
    hide_pending(app);
    let _ = app.emit_to(LABEL, "selection://changed", ());
    if dismissed.current == Some(SelectionTarget::Main) {
        let _ = app.emit_to("main", "selection://changed", ());
    }
}

fn offer(
    app: &AppHandle,
    text: &str,
    expanded: bool,
    too_long: bool,
    source: SelectionSource,
) -> AppResult<bool> {
    let Some(candidate) = new_candidate(text, expanded, too_long, source) else {
        return Ok(false);
    };
    app.state::<AppServices>().lifecycle.check_admission()?;
    let outcome = SELECTION.lock().offer(candidate, || {
        cancel_translation(app);
    });
    match outcome {
        OfferOutcome::Pending => {
            PENDING.hide(app);
            if let Err(error) = panels::notify(app, PENDING_LABEL) {
                dismiss_pending(app);
                return Err(error);
            }
        }
        OfferOutcome::Panel(dismissed) => {
            RESULT.hide(app);
            if dismissed.pending {
                hide_pending(app);
            }
            if dismissed.current == Some(SelectionTarget::Main) {
                let _ = app.emit_to("main", "selection://changed", ());
            }
            if let Err(error) = panels::notify(app, LABEL) {
                dismiss(app);
                return Err(error);
            }
        }
    }
    Ok(true)
}

fn promote_pending(app: &AppHandle, id: &str) -> AppResult<()> {
    if !SELECTION
        .lock()
        .promote_pending(id, || cancel_translation(app))
    {
        return Ok(());
    }
    hide_pending(app);
    panels::notify(app, LABEL).inspect_err(|_| platform::discard(app))
}

pub(crate) fn show_main(app: &AppHandle) -> AppResult<()> {
    if let Some(main) = app.get_webview_window("main") {
        main.unminimize()?;
        main.show()?;
        main.set_focus()?;
    }
    Ok(())
}

pub(super) fn action(window: &WebviewWindow, action: SelectionAction) -> AppResult<()> {
    let app = window.app_handle();
    match (window.label(), action) {
        ("main", SelectionAction::Offer { text }) => {
            if platform::can_offer() && window.is_focused()? && !SELECTION.lock().in_main() {
                platform::anchor(app)?;
                return offer(app, &text, false, false, SelectionSource::Mouse).map(|_| ());
            }
        }
        ("main", action) => return platform::main_action(window, action),
        (
            LABEL,
            SelectionAction::Presented {
                id,
                expanded,
                height,
            },
        ) => {
            // Only reveal a frame after the WebView has committed this selection.
            // A suspended or newly created WebView may still contain the previous card.
            if SELECTION.lock().can_present(&id, expanded) {
                RESULT.present(window, id, expanded, height.unwrap_or(0))?;
            } else if !expanded {
                return Err(AppError::custom(CustomErrorCode::TranslationCancelled));
            }
        }
        (
            PENDING_LABEL,
            SelectionAction::Presented {
                id,
                expanded: false,
                ..
            },
        ) => {
            if !SELECTION.lock().pending_has(&id) {
                return Err(AppError::custom(CustomErrorCode::TranslationCancelled));
            }
            PENDING.present(window, id, false, 0)?;
        }
        (LABEL, SelectionAction::Exited { id }) => {
            RESULT.finish_exit(app, &id);
        }
        (PENDING_LABEL, SelectionAction::Exited { id }) => {
            PENDING.finish_exit(app, &id);
        }
        (PENDING_LABEL, SelectionAction::Expand { id }) => promote_pending(app, &id)?,
        (LABEL, SelectionAction::Expand { id }) => {
            if SELECTION.lock().expand(&id) {
                RESULT.hide(app);
                panels::notify(app, LABEL).inspect_err(|_| platform::discard(app))?;
            }
        }
        (LABEL, SelectionAction::SetPinned { id, pinned }) => {
            if !SELECTION.lock().set_pinned(&id, pinned) {
                return Err(invalid());
            }
            platform::pinned(app, pinned);
            if !pinned {
                dismiss_pending(app);
            }
            app.emit_to(LABEL, "selection://changed", ())?;
        }
        (LABEL, SelectionAction::Close { id }) => {
            if SELECTION.lock().panel_has(&id) {
                platform::discard(app);
            }
        }
        (LABEL, SelectionAction::Model { id }) => {
            if SELECTION.lock().panel_has(&id) {
                platform::discard(app);
                show_main(app)?;
                app.emit_to("main", "selection://model", ())?;
            }
        }
        (LABEL, SelectionAction::OpenTool { id }) => {
            if !SELECTION.lock().handoff(&id, || {
                cancel_translation(app);
            }) {
                return Err(invalid());
            }
            platform::handoff(app);
            dismiss_pending(app);
            RESULT.hide(app);
            let _ = app.emit_to(LABEL, "selection://changed", ());
            let result = show_main(app).and_then(|()| {
                app.emit_to("main", "selection://tool", ())?;
                app.emit_to("main", "selection://changed", ())?;
                Ok(())
            });
            if result.is_err() {
                platform::discard(app);
            }
            result?;
        }
        _ => return Err(invalid()),
    }
    Ok(())
}
