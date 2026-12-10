//! Opt-in Windows text selection capture. UI Automation objects stay on their MTA thread.
#[cfg(windows)]
mod capture;
#[cfg(windows)]
mod clipboard;
#[cfg(windows)]
mod panel;
#[cfg(windows)]
pub use panel::PanelMousePassthrough;
#[cfg(any(test, windows))]
mod range_anchor;
#[cfg(windows)]
mod reader;
#[cfg(windows)]
pub use capture::{Capture, Event, Ticket};

#[cfg(windows)]
mod qa_trace;
#[cfg(windows)]
pub use qa_trace::QaStage;

#[cfg(any(test, windows))]
mod gesture;
#[cfg(any(test, windows))]
mod select_all;

#[cfg(any(test, windows))]
mod copy_revision;
#[cfg(any(test, windows))]
mod text;

#[cfg(windows)]
pub fn set_panel_visible(handle: isize, visible: bool) -> std::io::Result<()> {
    use windows::Win32::{
        Foundation::HWND,
        UI::WindowsAndMessaging::{
            SetWindowPos, HWND_TOPMOST, SWP_HIDEWINDOW, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE,
            SWP_NOZORDER, SWP_SHOWWINDOW,
        },
    };
    // An ordinary WebviewWindow::show activates an existing HWND. Keep visibility and Z order native on both paths.
    let change = if visible {
        SWP_SHOWWINDOW
    } else {
        SWP_HIDEWINDOW | SWP_NOZORDER
    };
    unsafe {
        SetWindowPos(
            HWND(handle as _),
            Some(HWND_TOPMOST),
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | change,
        )
    }
    .map_err(reader::io_error)
}
