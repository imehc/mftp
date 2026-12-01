use super::{
    SelectionAction, SelectionCandidate, SelectionPositionMode, SelectionSource, SelectionStatus,
};
use crate::{
    app::services::AppServices,
    error::{AppError, AppResult, CustomErrorCode},
};
use parking_lot::Mutex;
use std::{
    ffi::{c_char, c_void, CStr, CString},
    sync::OnceLock,
};
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};
use tauri_plugin_opener::OpenerExt;

mod panels;

pub(crate) const LABEL: &str = "translation-selection";
pub(crate) const PENDING_LABEL: &str = "translation-selection-pending";
static APP: OnceLock<AppHandle> = OnceLock::new();
struct CurrentSelection {
    candidate: SelectionCandidate,
    in_main: bool,
}

static CURRENT: Mutex<Option<CurrentSelection>> = Mutex::new(None);
static PENDING: Mutex<Option<SelectionCandidate>> = Mutex::new(None);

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
    fn mftp_selection_position(window: *mut c_void, expanded: bool, height: u32);
    fn mftp_selection_present_pending(window: *mut c_void);
    fn mftp_selection_discard();
    fn mftp_selection_handoff();
    fn mftp_selection_set_pinned(pinned: bool);
    fn mftp_selection_set_position_mode(fixed: bool);
}

pub(crate) fn install(app: &AppHandle) {
    const MENU_BAR_ICON: &[u8] = include_bytes!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/icons/macos/menu-bar.png"
    ));
    if APP.set(app.clone()).is_ok() {
        unsafe { mftp_selection_install(handle, MENU_BAR_ICON.as_ptr(), MENU_BAR_ICON.len()) }
    }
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

pub(super) fn status() -> SelectionStatus {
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

pub(super) async fn on_main<T: Send + 'static>(
    window: &WebviewWindow,
    work: impl FnOnce() -> AppResult<T> + Send + 'static,
) -> AppResult<T> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    window.run_on_main_thread(move || {
        let _ = tx.send(work());
    })?;
    rx.await
        .map_err(|_| AppError::external("selection:closed", "AppKit main loop stopped"))?
}

fn invalid() -> AppError {
    AppError::custom(CustomErrorCode::TranslationInputInvalid)
}

pub(super) fn current(window: &WebviewWindow) -> AppResult<Option<SelectionCandidate>> {
    if window.label() == PENDING_LABEL {
        return Ok(PENDING.lock().as_ref().map(|candidate| SelectionCandidate {
            text: String::new(),
            ..candidate.clone()
        }));
    }
    if window.label() != LABEL && window.label() != "main" {
        return Err(invalid());
    }
    Ok(CURRENT
        .lock()
        .as_ref()
        .filter(|item| item.in_main == (window.label() == "main"))
        .map(|item| item.candidate.clone()))
}

// Cancel and admission both take the selection lock before the translation lock.
pub(crate) fn with_current<T>(
    id: Option<&str>,
    text: &str,
    start: impl FnOnce() -> AppResult<T>,
) -> AppResult<T> {
    let current = CURRENT.lock();
    if !current.as_ref().is_some_and(|item| {
        let c = &item.candidate;
        !item.in_main && !c.too_long && Some(c.id.as_str()) == id && c.expanded && c.text == text
    }) {
        return Err(AppError::custom(CustomErrorCode::TranslationCancelled));
    }
    start()
}

fn dismiss_pending(app: &AppHandle) {
    if PENDING.lock().take().is_some() {
        panels::hide(app, PENDING_LABEL);
        let _ = app.emit_to(PENDING_LABEL, "selection://changed", ());
    }
}

fn dismiss(app: &AppHandle) {
    dismiss_pending(app);
    let mut current = CURRENT.lock();
    let Some(item) = current.take() else { return };
    if let Some(state) = app.try_state::<AppServices>() {
        let _ = state.translation.cancel_owner(LABEL);
    }
    drop(current);
    panels::hide(app, LABEL);
    let label = if item.in_main { "main" } else { LABEL };
    let _ = app.emit_to(label, "selection://changed", ());
}

fn offer(
    app: &AppHandle,
    text: &str,
    expanded: bool,
    too_long: bool,
    source: SelectionSource,
) -> AppResult<()> {
    let text = text.trim();
    if (!too_long && text.is_empty()) || text.contains('\0') {
        return Ok(());
    }
    app.state::<AppServices>().lifecycle.check_admission()?;
    let pinned = CURRENT
        .lock()
        .as_ref()
        .is_some_and(|item| item.candidate.pinned);
    let candidate = SelectionCandidate {
        id: uuid::Uuid::new_v4().to_string(),
        text: text.into(),
        expanded: expanded && !pinned,
        pinned: false,
        too_long,
        source,
        waiting_for_request_id: None,
    };
    if pinned {
        dismiss_pending(app);
        *PENDING.lock() = Some(candidate);
        if let Err(error) = panels::notify(app, PENDING_LABEL) {
            dismiss_pending(app);
            return Err(error);
        }
    } else {
        dismiss(app);
        *CURRENT.lock() = Some(CurrentSelection {
            in_main: false,
            candidate,
        });
        if let Err(error) = panels::notify(app, LABEL) {
            dismiss(app);
            return Err(error);
        }
    }
    Ok(())
}

fn promote_pending(app: &AppHandle, id: &str) -> AppResult<()> {
    {
        let mut current = CURRENT.lock();
        let Some(item) = current
            .as_mut()
            .filter(|item| !item.in_main && item.candidate.pinned)
        else {
            return Ok(());
        };
        let mut pending = PENDING.lock();
        if !pending.as_ref().is_some_and(|candidate| candidate.id == id) {
            return Ok(());
        }
        if let Some(mut candidate) = pending.take() {
            // The old worker owns the engine until it exits. The result card
            // may wait for this exact request, never for an unrelated job.
            candidate.waiting_for_request_id =
                app.state::<AppServices>().translation.cancel_owner(LABEL);
            candidate.expanded = true;
            candidate.pinned = true;
            item.candidate = candidate;
        }
    }
    panels::hide(app, PENDING_LABEL);
    let _ = app.emit_to(PENDING_LABEL, "selection://changed", ());
    panels::notify(app, LABEL)
}

pub(crate) fn show_main(app: &AppHandle) -> AppResult<()> {
    if let Some(main) = app.get_webview_window("main") {
        main.unminimize()?;
        main.show()?;
        main.set_focus()?;
    }
    Ok(())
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
        ),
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

pub(super) fn action(window: &WebviewWindow, action: SelectionAction) -> AppResult<()> {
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
        ("main", SelectionAction::Offer { text })
            if unsafe {
                mftp_selection_trusted() && mftp_selection_enabled() && !mftp_selection_paused()
            } && window.is_focused()?
                && !CURRENT.lock().as_ref().is_some_and(|item| item.in_main) =>
        {
            unsafe {
                mftp_selection_anchor();
            }
            let too_long = text.len() > 32 * 1024;
            return offer(
                app,
                if too_long { "" } else { &text },
                too_long,
                too_long,
                SelectionSource::Mouse,
            );
        }
        ("main", SelectionAction::Offer { .. }) => {}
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
            if CURRENT.lock().as_ref().is_some_and(|item| {
                !item.in_main && item.candidate.id == id && item.candidate.expanded == expanded
            }) {
                unsafe {
                    mftp_selection_position(window.ns_window()?, expanded, height.unwrap_or(0));
                }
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
            if PENDING
                .lock()
                .as_ref()
                .is_some_and(|candidate| candidate.id == id)
            {
                unsafe { mftp_selection_present_pending(window.ns_window()?) };
            }
        }
        (PENDING_LABEL, SelectionAction::Expand { id }) => promote_pending(app, &id)?,
        (LABEL, SelectionAction::Expand { id }) => {
            let mut current = CURRENT.lock();
            if let Some(item) = current
                .as_mut()
                .filter(|item| !item.in_main && item.candidate.id == id)
            {
                item.candidate.expanded = true;
                drop(current);
                panels::notify(app, LABEL)?;
            }
        }
        (LABEL, SelectionAction::SetPinned { id, pinned }) => {
            {
                let mut current = CURRENT.lock();
                let item = current
                    .as_mut()
                    .filter(|item| {
                        !item.in_main
                            && item.candidate.id == id
                            && item.candidate.expanded
                            && (!pinned || !item.candidate.too_long)
                    })
                    .ok_or_else(invalid)?;
                item.candidate.pinned = pinned;
                unsafe { mftp_selection_set_pinned(pinned) };
            }
            if !pinned {
                dismiss_pending(app);
            }
            app.emit_to(LABEL, "selection://changed", ())?;
        }
        (LABEL, SelectionAction::Close { id }) => {
            if panel_has(&id) {
                unsafe { mftp_selection_discard() };
            }
        }
        (LABEL, SelectionAction::Model { id }) => {
            if panel_has(&id) {
                unsafe { mftp_selection_discard() };
                show_main(app)?;
                app.emit_to("main", "selection://model", ())?;
            }
        }
        (LABEL, SelectionAction::OpenTool { id }) => {
            {
                let mut current = CURRENT.lock();
                let item = current
                    .as_mut()
                    .filter(|item| {
                        !item.in_main
                            && item.candidate.id == id
                            && item.candidate.expanded
                            && !item.candidate.too_long
                    })
                    .ok_or_else(invalid)?;
                item.in_main = true;
                item.candidate.pinned = false;
                let _ = app.state::<AppServices>().translation.cancel_owner(LABEL);
            }
            unsafe { mftp_selection_handoff() };
            dismiss_pending(app);
            panels::hide(app, LABEL);
            let _ = app.emit_to(LABEL, "selection://changed", ());
            let result = show_main(app).and_then(|()| {
                app.emit_to("main", "selection://tool", ())?;
                app.emit_to("main", "selection://changed", ())?;
                Ok(())
            });
            if result.is_err() {
                unsafe { mftp_selection_discard() };
            }
            result?;
        }
        _ => return Err(invalid()),
    }
    Ok(())
}

fn panel_has(id: &str) -> bool {
    CURRENT
        .lock()
        .as_ref()
        .is_some_and(|item| !item.in_main && item.candidate.id == id)
}

pub(crate) async fn reset() -> AppResult<()> {
    if let Some(window) = APP.get().and_then(|app| app.get_webview_window("main")) {
        on_main(&window.clone(), move || {
            unsafe {
                mftp_selection_enable(false, false);
            }
            window.emit_to("main", "selection://status", ())?;
            Ok(())
        })
        .await?;
    }
    Ok(())
}
