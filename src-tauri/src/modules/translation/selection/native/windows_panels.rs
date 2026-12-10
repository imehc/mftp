use super::{AppHandle, AppResult, Emitter, Manager, Mutex, WebviewWindow, LABEL, PENDING_LABEL};
use crate::error::AppError;
use mftp_windows_selection::PanelMousePassthrough;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindowBuilder};

static ANCHOR: Mutex<(i32, i32)> = Mutex::new((0, 0));
static FIXED: AtomicBool = AtomicBool::new(false);
static LAST_CARD: Mutex<Option<(i32, i32)>> = Mutex::new(None);
static EXPANDED: AtomicBool = AtomicBool::new(false);
static PANEL_MOUSE: Mutex<PanelMousePassthrough> = Mutex::new(PanelMousePassthrough::new());
static PENDING_MOUSE: Mutex<PanelMousePassthrough> = Mutex::new(PanelMousePassthrough::new());
pub(super) fn fixed(value: bool) {
    FIXED.store(value, Ordering::Release);
}
pub(super) fn set_anchor(point: (i32, i32)) {
    *ANCHOR.lock() = point;
}

pub(super) fn prepare(app: &AppHandle) -> AppResult<()> {
    // WebView2 creation must be off the UI thread. The first visible paint waits for Presented.
    for label in [LABEL, PENDING_LABEL] {
        if app.get_webview_window(label).is_some() {
            continue;
        }
        let window =
            WebviewWindowBuilder::new(app, label, WebviewUrl::App("selection.html".into()))
                .decorations(false)
                .resizable(false)
                .always_on_top(true)
                .skip_taskbar(true)
                .focused(false)
                .focusable(false)
                .visible(false)
                .transparent(true)
                .shadow(false)
                .inner_size(46., 46.)
                .build()?;
        if label == LABEL {
            window.on_window_event(|event| {
                if let tauri::WindowEvent::Moved(p) = event {
                    if EXPANDED.load(Ordering::Acquire) {
                        *LAST_CARD.lock() = Some((p.x, p.y));
                    }
                }
            });
        }
    }
    Ok(())
}
pub(super) fn notify(app: &AppHandle, label: &str) -> AppResult<()> {
    app.emit_to(label, "selection://changed", ())?;
    Ok(())
}
pub(super) fn hide(app: &AppHandle, label: &str) {
    if label == LABEL {
        EXPANDED.store(false, Ordering::Release);
    }
    if let Some(w) = app.get_webview_window(label) {
        if let Ok(handle) = w.hwnd() {
            let _ = mftp_windows_selection::set_panel_visible(handle.0 as isize, false);
        }
    }
}

pub(super) fn mouse_passthrough(app: &AppHandle, label: &str, ignore: bool) -> AppResult<()> {
    let window = app.get_webview_window(label).ok_or_else(|| {
        AppError::external("selection:closed", "Selection panel no longer exists")
    })?;
    let mouse = if label == PENDING_LABEL {
        &PENDING_MOUSE
    } else {
        &PANEL_MOUSE
    };
    mouse.lock().set(window.hwnd()?.0 as isize, ignore)?;
    Ok(())
}

pub(crate) fn present(window: &WebviewWindow, expanded: bool, height: u32) -> AppResult<()> {
    let anchor = *ANCHOR.lock();
    let last = *LAST_CARD.lock();
    let fixed = expanded && (FIXED.load(Ordering::Acquire) || EXPANDED.load(Ordering::Acquire));
    let saved = if fixed { last } else { None };
    let point = saved.unwrap_or(anchor);
    let Some(monitor) = window
        .monitor_from_point(point.0.into(), point.1.into())?
        .or(window.primary_monitor()?)
    else {
        return Err(AppError::external(
            "selection:display",
            "Could not present selection panel on a display",
        ));
    };
    let area = monitor.work_area();
    let scale = monitor.scale_factor();
    let pixels = |value: u32| (f64::from(value) * scale).round() as u32;
    let w = pixels(if expanded { 360 } else { 46 }).min(area.size.width);
    let h = pixels(if expanded { height.clamp(72, 360) } else { 46 }).min(area.size.height);
    let origin = |p: i32, edge: i32, span: u32, size: u32| {
        let max = edge.saturating_add_unsigned(span - size);
        let gap = pixels(8) as i32;
        let p = if saved.is_some() {
            p
        } else if p.saturating_add(gap) <= max {
            p.saturating_add(gap)
        } else {
            p.saturating_sub_unsigned(size).saturating_sub(gap)
        };
        p.clamp(edge, max)
    };
    if window.label() == LABEL {
        EXPANDED.store(expanded, Ordering::Release);
    }
    if expanded && height == 0 {
        mftp_windows_selection::set_panel_visible(window.hwnd()?.0 as isize, false)?;
    }
    let x = origin(point.0, area.position.x, area.size.width, w);
    let y = origin(point.1, area.position.y, area.size.height, h);
    window.set_position(PhysicalPosition::new(x, y))?;
    window.set_size(PhysicalSize::new(w, h))?;
    if expanded {
        *LAST_CARD.lock() = Some((x, y));
    }
    if !expanded || height > 0 {
        mftp_windows_selection::set_panel_visible(window.hwnd()?.0 as isize, true)?;
    }
    Ok(())
}
