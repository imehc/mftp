use std::ffi::c_void;

use crate::app::desktop_window::{WindowChromeFullscreen, MAIN_MIN_SIZE};
use tauri::{Emitter, Manager};

unsafe extern "C" {
    fn mftp_window_chrome_install(
        window: *mut c_void,
        context: *mut c_void,
        changed: extern "C" fn(*mut c_void, bool),
        release: extern "C" fn(*mut c_void),
    );
}

extern "C" fn fullscreen_changed(context: *mut c_void, fullscreen: bool) {
    // The native owner retains this context until observer teardown.
    let app = unsafe { &*context.cast::<tauri::AppHandle>() };
    let _ = app.emit_to(
        "main",
        "window://chrome-fullscreen",
        WindowChromeFullscreen { fullscreen },
    );
}

extern "C" fn release_context(context: *mut c_void) {
    // Called exactly once by the native owner, including duplicate installation.
    unsafe { drop(Box::from_raw(context.cast::<tauri::AppHandle>())) };
}

pub(crate) fn install(app: &tauri::AppHandle) -> tauri::Result<()> {
    if let Some(window) = app.get_webview_window("main") {
        // Reapply after window-state restores a potentially undersized AppKit frame.
        window.set_min_size(Some(MAIN_MIN_SIZE))?;
        // Setup runs on the main thread. The adapter keeps only a weak NSWindow
        // reference and removes its observers when that window closes.
        let native = window.ns_window()?;
        let context = Box::into_raw(Box::new(app.clone())).cast();
        unsafe { mftp_window_chrome_install(native, context, fullscreen_changed, release_context) };
    }
    Ok(())
}
