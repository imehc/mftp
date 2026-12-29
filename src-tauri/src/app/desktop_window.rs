#[derive(Clone, serde::Serialize, specta::Type)]
pub(crate) struct WindowChromeFullscreen {
    pub fullscreen: bool,
}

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
    // Apply after all config overlays, before Tauri creates the main window.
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
