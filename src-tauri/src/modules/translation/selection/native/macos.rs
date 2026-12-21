use super::*;
use std::ffi::{c_char, c_void, CStr, CString};
use tauri_plugin_opener::OpenerExt;
extern "C" {
    fn mftp_selection_install(
        handler: extern "C" fn(i32, *const c_char),
        icon_png: *const u8,
        icon_length: usize,
    );
    fn mftp_selection_enabled() -> bool;
    fn mftp_selection_trusted() -> bool;
    fn mftp_selection_paused() -> bool;
    fn mftp_selection_anchor();
    fn mftp_selection_stop();
    fn mftp_selection_enable(enabled: bool, prompt: bool);
    fn mftp_selection_labels(
        open: *const c_char,
        pause: *const c_char,
        resume: *const c_char,
        quit: *const c_char,
    );
    fn mftp_selection_position(window: *mut c_void, expanded: bool, height: u32) -> bool;
    fn mftp_selection_present_pending(window: *mut c_void) -> bool;
    fn mftp_selection_discard();
    fn mftp_selection_handoff();
    fn mftp_selection_set_pinned(pinned: bool);
    fn mftp_selection_set_position_mode(fixed: bool);
}

pub(crate) fn install(_app: &AppHandle) {
    const MENU_BAR_ICON: &[u8] = include_bytes!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/icons/macos/menu-bar.png"
    ));
    unsafe { mftp_selection_install(handle, MENU_BAR_ICON.as_ptr(), MENU_BAR_ICON.len()) }
}

pub(crate) fn stop() {
    if APP.get().is_some() {
        unsafe {
            mftp_selection_stop();
        }
    }
}

pub(crate) fn enabled() -> bool {
    unsafe { mftp_selection_enabled() }
}

pub(crate) fn status() -> SelectionStatus {
    // Refresh the native monitors before sampling their effective state.
    let trusted = unsafe { mftp_selection_trusted() };
    SelectionStatus {
        enabled: enabled(),
        trusted,
        paused: unsafe { mftp_selection_paused() },
        permission_app: application_bundle()
            .and_then(|url| url.file_stem()?.to_str().map(str::to_owned)),
    }
}

fn application_bundle() -> Option<std::path::PathBuf> {
    static BUNDLE: OnceLock<Option<std::path::PathBuf>> = OnceLock::new();
    BUNDLE
        .get_or_init(|| {
            let exe = std::env::current_exe().ok()?;
            let bundle = exe.parent()?.parent()?.parent()?;
            (bundle.extension()? == "app").then(|| bundle.to_owned())
        })
        .clone()
}

extern "C" fn handle(kind: i32, raw: *const c_char) {
    let Some(app) = APP.get() else {
        return;
    };
    let result = match kind {
        0 => {
            dismiss(app);
            Ok(())
        }
        9 => {
            dismiss_pending(app);
            Ok(())
        }
        10 => {
            dismiss_immediately(app);
            Ok(())
        }
        1 | 2 | 7 if !raw.is_null() => {
            // The NSString owns this UTF-8 buffer until the synchronous callback returns.
            unsafe { CStr::from_ptr(raw) }
                .to_str()
                .map_err(|_| invalid())
                .and_then(|s| {
                    offer(
                        app,
                        s,
                        kind == 2,
                        false,
                        match kind {
                            2 => SelectionSource::Service,
                            7 => SelectionSource::Keyboard,
                            _ => SelectionSource::Mouse,
                        },
                    )
                    .map(|_| ())
                })
        }
        6 | 8 => offer(
            app,
            "",
            true,
            true,
            if kind == 8 {
                SelectionSource::Keyboard
            } else {
                SelectionSource::Mouse
            },
        )
        .map(|_| ()),
        3 => show_main(app),
        4 => {
            app.exit(0);
            Ok(())
        }
        5 => app
            .emit_to("main", "selection://status", ())
            .map_err(Into::into),
        _ => Ok(()),
    };
    if let Err(e) = result {
        crate::runtime_log!("selection action failed: {}", e.code);
    }
}

pub(super) fn main_action(window: &WebviewWindow, action: SelectionAction) -> AppResult<()> {
    let app = window.app_handle();
    match (window.label(), action) {
        ("main", SelectionAction::OpenAccessibility) => {
            app.opener().open_url(
                "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility",
                None::<&str>,
            )?;
        }
        ("main", SelectionAction::RevealApplication) => {
            app.opener()
                .reveal_item_in_dir(application_bundle().ok_or_else(invalid)?)?;
        }
        ("main", SelectionAction::Enable { enabled }) => {
            unsafe {
                mftp_selection_enable(enabled, enabled);
            }
            app.emit_to("main", "selection://status", ())?;
        }
        ("main", SelectionAction::PositionMode { mode }) => {
            unsafe {
                mftp_selection_set_position_mode(matches!(mode, SelectionPositionMode::Fixed))
            };
        }
        (
            "main",
            SelectionAction::Labels {
                open,
                pause,
                resume,
                quit,
            },
        ) => {
            let values = [open, pause, resume, quit].map(CString::new);
            let [Ok(open), Ok(pause), Ok(resume), Ok(quit)] = values else {
                return Err(invalid());
            };
            unsafe {
                mftp_selection_labels(
                    open.as_ptr(),
                    pause.as_ptr(),
                    resume.as_ptr(),
                    quit.as_ptr(),
                );
            }
        }
        _ => return Err(invalid()),
    }
    Ok(())
}

pub(super) fn can_offer() -> bool {
    unsafe { mftp_selection_trusted() && mftp_selection_enabled() && !mftp_selection_paused() }
}

pub(super) fn anchor(_: &AppHandle) -> AppResult<()> {
    unsafe { mftp_selection_anchor() };
    Ok(())
}
pub(super) fn present(window: &WebviewWindow, expanded: bool, height: u32) -> AppResult<()> {
    let positioned = unsafe {
        if window.label() == PENDING_LABEL {
            mftp_selection_present_pending(window.ns_window()?)
        } else {
            mftp_selection_position(window.ns_window()?, expanded, height)
        }
    };
    if positioned {
        Ok(())
    } else {
        Err(AppError::external(
            "selection:display",
            "Could not present selection panel on a display",
        ))
    }
}
pub(super) fn pinned(_: &AppHandle, pinned: bool) {
    unsafe { mftp_selection_set_pinned(pinned) }
}
pub(super) fn discard(_: &AppHandle) {
    unsafe { mftp_selection_discard() }
}
pub(super) fn handoff(_: &AppHandle) {
    unsafe { mftp_selection_handoff() }
}
pub(crate) async fn reset() -> AppResult<()> {
    if let Some(app) = APP.get() {
        on_main(app, move || {
            unsafe {
                mftp_selection_enable(false, false);
            }
            app.emit_to("main", "selection://status", ())?;
            Ok(())
        })
        .await?;
    }
    Ok(())
}

fn permission_reset_command(identifier: &str) -> std::process::Command {
    let mut command = std::process::Command::new("/usr/bin/tccutil");
    command.args(["reset", "Accessibility", identifier]);
    command
}

pub(crate) async fn reset_permission(window: &WebviewWindow) -> AppResult<()> {
    if window.label() != "main" {
        return Err(invalid());
    }
    let identifier = window.app_handle().config().identifier.clone();
    crate::core::execution::run_blocking(move || {
        let output = permission_reset_command(&identifier)
            .output()
            .map_err(|_| {
                AppError::external(
                    "selection:permission_reset",
                    "Could not run the accessibility permission reset",
                )
            })?;
        if output.status.success() {
            Ok(())
        } else {
            Err(AppError::external(
                "selection:permission_reset",
                "Could not reset the accessibility permission",
            ))
        }
    })
    .await?;
    super::reset().await
}

#[cfg(test)]
#[path = "macos_tests.rs"]
mod tests;
