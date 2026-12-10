use std::io;
use windows::Win32::{
    Foundation::{GetLastError, SetLastError, COLORREF, ERROR_SUCCESS, HWND},
    UI::WindowsAndMessaging::{
        GetWindowLongW, SetLayeredWindowAttributes, SetWindowLongW, SetWindowPos, GWL_EXSTYLE,
        LWA_ALPHA, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER,
        WS_EX_LAYERED, WS_EX_TRANSPARENT,
    },
};

// Visibility is managed with nonactivating SetWindowPos. Applying all of Tao's
// cached window flags here would hide the still-visible HWND during the fade.
#[derive(Default)]
pub struct PanelMousePassthrough {
    added: Option<(isize, i32)>,
}

impl PanelMousePassthrough {
    pub const fn new() -> Self {
        Self { added: None }
    }

    pub fn set(&mut self, handle: isize, ignore: bool) -> io::Result<()> {
        // A recreated window starts with its own styles.
        self.added = self.added.filter(|(old, _)| *old == handle);
        if ignore == self.added.is_some() {
            return Ok(());
        }
        let hwnd = HWND(handle as _);
        let before = window_long(|| unsafe { GetWindowLongW(hwnd, GWL_EXSTYLE) })?;
        let flags = (WS_EX_LAYERED | WS_EX_TRANSPARENT).0 as i32;
        let (after, added) = match self.added {
            Some((_, added)) => (before & !added, None),
            None => (before | flags, Some((handle, flags & !before))),
        };
        window_long(|| unsafe { SetWindowLongW(hwnd, GWL_EXSTYLE, after) })?;
        self.added = added;
        if ignore && before & WS_EX_LAYERED.0 as i32 == 0 {
            // A newly layered HWND needs an initial opacity to remain visible.
            // Preserve existing layered windows' per-pixel or constant alpha.
            unsafe { SetLayeredWindowAttributes(hwnd, COLORREF(0), 255, LWA_ALPHA) }
                .map_err(crate::reader::io_error)?;
        }
        unsafe {
            SetWindowPos(
                hwnd,
                None,
                0,
                0,
                0,
                0,
                SWP_FRAMECHANGED | SWP_NOACTIVATE | SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER,
            )
        }
        .map_err(crate::reader::io_error)
    }
}

fn window_long(operation: impl FnOnce() -> i32) -> io::Result<i32> {
    // Both GetWindowLongW and SetWindowLongW can return zero on success.
    unsafe { SetLastError(ERROR_SUCCESS) };
    let value = operation();
    if value == 0 {
        let error = unsafe { GetLastError() };
        if error != ERROR_SUCCESS {
            return Err(io::Error::from_raw_os_error(error.0 as i32));
        }
    }
    Ok(value)
}
