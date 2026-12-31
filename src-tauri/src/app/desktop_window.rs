#[derive(Clone, serde::Serialize, specta::Type)]
pub(crate) struct WindowChromeFullscreen {
    pub fullscreen: bool,
}

// Keep the main window above the 48rem desktop breakpoint with the sidebar expanded.
#[cfg(desktop)]
pub(crate) const MAIN_MIN_SIZE: tauri::LogicalSize<f64> = tauri::LogicalSize::new(880.0, 560.0);

#[cfg(desktop)]
pub(super) fn prepare(config: &mut tauri::Config) {
    let Some(window) = config
        .app
        .windows
        .iter_mut()
        .find(|window| window.label == "main")
    else {
        return;
    };
    // Dev and QA overlays replace the entire windows array.
    window.min_width = Some(MAIN_MIN_SIZE.width);
    window.min_height = Some(MAIN_MIN_SIZE.height);

    #[cfg(target_os = "macos")]
    {
        window.decorations = true;
        window.title_bar_style = tauri::TitleBarStyle::Overlay;
        window.hidden_title = true;
        // AppKit owns both the spacing and position; Tao must not reapply an inset.
        window.traffic_light_position = None;
    }
    #[cfg(not(target_os = "macos"))]
    {
        window.decorations = false;
        window.shadow = true;
    }
}

#[cfg(all(test, desktop))]
#[path = "desktop_window_tests.rs"]
mod tests;
