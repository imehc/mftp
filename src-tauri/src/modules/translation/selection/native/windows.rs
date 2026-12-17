use super::*;
use crate::core::execution::run_blocking;
use mftp_windows_selection::{Capture, Event, QaStage};
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::TrayIconBuilder;

static CHANGES: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
static CAPTURE: Mutex<Option<Capture>> = Mutex::new(None);
static ENABLED: AtomicBool = AtomicBool::new(false);
static PAUSED: AtomicBool = AtomicBool::new(false);
static INITIALIZED: AtomicBool = AtomicBool::new(false);
static LABELS: Mutex<Option<[String; 4]>> = Mutex::new(None);
const TRAY: &str = "translation-selection";
const QA_IDENTIFIER: &str = "com.imehc.mftp.qa";

pub(crate) fn install(app: &AppHandle) {
    // Tray icons can be recreated; application-wide menu listeners must only be registered once.
    app.on_menu_event(|app, event| match event.id().as_ref() {
        "selection.open" => {
            let _ = show_main(app);
        }
        "selection.quit" => app.exit(0),
        "selection.toggle" => {
            let app = app.clone();
            tauri::async_runtime::spawn(async move {
                let _change = CHANGES.lock().await;
                if enabled() {
                    let paused = !PAUSED.load(Ordering::Acquire);
                    if let Err(e) = configure(app, true, paused, false).await {
                        crate::runtime_log!("selection pause failed: {}", e.code);
                    }
                }
            });
        }
        _ => {}
    });
}
pub(crate) fn enabled() -> bool {
    ENABLED.load(Ordering::Acquire)
}
pub(crate) fn status() -> SelectionStatus {
    SelectionStatus {
        enabled: enabled(),
        trusted: true,
        paused: PAUSED.load(Ordering::Acquire),
        permission_app: None,
    }
}

fn trace_selection_qa(generation: u64, stage: QaStage) {
    crate::core::logging::runtime_event(
        module_path!(),
        "selection-qa",
        "observed",
        format!("generation={generation} stage={stage:?}"),
        None,
    );
}

fn capture_event(app: &AppHandle, event: Event) {
    let target = app.clone();
    let _ = app.run_on_main_thread(move || {
        let active = enabled() && !PAUSED.load(Ordering::Acquire);
        match event {
            Event::Selection {
                ticket,
                text,
                oversized,
            } => {
                if !active || !ticket.current() {
                    ticket.trace(QaStage::StaleBeforeOffer);
                    return;
                }
                panels::set_anchor(ticket.point);
                let source = if ticket.keyboard {
                    SelectionSource::Keyboard
                } else {
                    SelectionSource::Mouse
                };
                match offer(&target, &text, false, oversized, source) {
                    Ok(true) => ticket.trace(QaStage::CandidateOffered),
                    Ok(false) => ticket.trace(QaStage::CandidateFiltered),
                    Err(err) => {
                        ticket.trace(QaStage::CandidateFailed);
                        crate::runtime_log!("selection offer failed: {}", err.code);
                    }
                }
            }
            Event::Outside(ticket) if active && ticket.current() => {
                if SELECTION.lock().is_pinned() {
                    dismiss_pending(&target);
                } else {
                    dismiss(&target);
                }
            }
            _ => {}
        }
    });
}

fn marker(app: &AppHandle) -> AppResult<std::path::PathBuf> {
    Ok(app.path().app_config_dir()?.join("selection-enabled"))
}

fn refresh_tray(app: &AppHandle, paused: bool) -> AppResult<()> {
    let [open, pause, resume, quit] = LABELS.lock().clone().unwrap_or_else(|| {
        [
            "Open MFTP".into(),
            "Pause Selection Translation".into(),
            "Resume Selection Translation".into(),
            "Quit MFTP".into(),
        ]
    });
    let open = MenuItem::with_id(app, "selection.open", open, true, None::<&str>)?;
    let toggle = MenuItem::with_id(
        app,
        "selection.toggle",
        if paused { resume } else { pause },
        true,
        None::<&str>,
    )?;
    let quit = MenuItem::with_id(app, "selection.quit", quit, true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &toggle, &quit])?;
    if let Some(tray) = app.tray_by_id(TRAY) {
        tray.set_menu(Some(menu))?;
        return Ok(());
    }
    let icon = app.default_window_icon().ok_or_else(invalid)?.clone();
    TrayIconBuilder::with_id(TRAY)
        .icon(icon)
        .tooltip("MFTP")
        .menu(&menu)
        .build(app)?;
    Ok(())
}

async fn configure(app: AppHandle, active: bool, paused: bool, persist: bool) -> AppResult<()> {
    let target = app.clone();
    run_blocking(move || {
        let file = marker(&target)?;
        if active {
            target.state::<AppServices>().lifecycle.check_admission()?;
            let main = target.get_webview_window("main").ok_or_else(invalid)?;
            panels::prepare(&target)?;
            let new_worker = if !paused && CAPTURE.lock().is_none() {
                let app = target.clone();
                let trace = (app.config().identifier == QA_IDENTIFIER)
                    .then_some(trace_selection_qa as fn(u64, QaStage));
                Some(Capture::start(
                    main.hwnd()?.0 as isize,
                    super::super::state::MAX_SELECTION_BYTES,
                    move |event| capture_event(&app, event),
                    trace,
                )?)
            } else {
                None
            };
            let setup = refresh_tray(&target, paused).and_then(|()| {
                if persist {
                    std::fs::create_dir_all(target.path().app_config_dir()?)?;
                    std::fs::write(file, [])?;
                }
                Ok(())
            });
            if let Err(e) = setup {
                if let Some(worker) = new_worker {
                    worker.stop();
                }
                if !enabled() {
                    target.remove_tray_by_id(TRAY);
                }
                return Err(e);
            }
            if let Some(worker) = new_worker {
                *CAPTURE.lock() = Some(worker);
            }
        } else if persist {
            match std::fs::remove_file(file) {
                Ok(()) => {}
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                Err(e) => return Err(e.into()),
            }
        }
        ENABLED.store(active, Ordering::Release);
        PAUSED.store(paused, Ordering::Release);
        if !active {
            target.remove_tray_by_id(TRAY);
        }
        Ok(())
    })
    .await?;
    let update = on_main(&app.clone(), move || {
        if !active {
            dismiss_immediately(&app);
        } else if paused {
            dismiss(&app);
        }
        app.emit_to("main", "selection://status", ())?;
        Ok(())
    })
    .await;
    if !active || paused {
        // The UI has already released its candidate while the reader drains.
        run_blocking(|| {
            stop_worker();
            Ok(())
        })
        .await?;
    }
    update
}
fn stop_worker() {
    let worker = CAPTURE.lock().take();
    if let Some(worker) = worker {
        worker.stop();
    }
}
pub(crate) fn stop() {
    // Shutdown runs on a lifecycle worker, while the event loop can finish an in-flight enable.
    let _change = CHANGES.blocking_lock();
    ENABLED.store(false, Ordering::Release);
    if let Some(app) = APP.get() {
        let _ = app.run_on_main_thread(move || {
            dismiss_immediately(app);
            let _ = app.remove_tray_by_id(TRAY);
        });
    }
    stop_worker();
}
pub(crate) async fn reset() -> AppResult<()> {
    let _change = CHANGES.lock().await;
    INITIALIZED.store(true, Ordering::Release);
    if let Some(app) = APP.get() {
        configure(app.clone(), false, false, true).await?;
    }
    Ok(())
}

pub(crate) async fn dispatch(window: WebviewWindow, action: SelectionAction) -> AppResult<()> {
    if window.label() == "main" {
        match action {
            SelectionAction::Enable { enabled } => {
                let _change = CHANGES.lock().await;
                INITIALIZED.store(true, Ordering::Release);
                return configure(window.app_handle().clone(), enabled, false, true).await;
            }
            SelectionAction::Labels {
                open,
                pause,
                resume,
                quit,
            } => {
                let _change = CHANGES.lock().await;
                *LABELS.lock() = Some([open, pause, resume, quit]);
                let app = window.app_handle().clone();
                if !INITIALIZED.swap(true, Ordering::AcqRel) {
                    let file = marker(&app)?;
                    if run_blocking(move || Ok(file.try_exists()?)).await? {
                        return configure(app, true, false, false).await;
                    }
                }
                if enabled() {
                    return refresh_tray(&app, PAUSED.load(Ordering::Acquire));
                }
                return Ok(());
            }
            _ => {}
        }
    }
    on_main(&window.app_handle().clone(), move || {
        super::action(&window, action)
    })
    .await
}

pub(super) fn main_action(_: &WebviewWindow, action: SelectionAction) -> AppResult<()> {
    match action {
        SelectionAction::PositionMode { mode } => {
            panels::fixed(matches!(mode, SelectionPositionMode::Fixed));
            Ok(())
        }
        _ => Err(invalid()),
    }
}
pub(super) fn can_offer() -> bool {
    enabled() && !PAUSED.load(Ordering::Acquire)
}

pub(super) fn anchor(app: &AppHandle) -> AppResult<()> {
    let p = app.cursor_position()?;
    panels::set_anchor((p.x as i32, p.y as i32));
    Ok(())
}
pub(super) use super::panels::present;
fn invalidate_capture() {
    if let Some(capture) = CAPTURE.lock().as_ref() {
        capture.invalidate();
    }
}

pub(super) fn pinned(_app: &AppHandle, _pinned: bool) {
    invalidate_capture();
}
pub(super) fn discard(app: &AppHandle) {
    invalidate_capture();
    dismiss(app);
}
pub(super) fn handoff(_: &AppHandle) {
    invalidate_capture();
}
