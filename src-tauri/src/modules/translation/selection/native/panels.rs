use super::{LABEL, PENDING_LABEL};
use crate::error::{AppError, AppResult};
use tauri::{AppHandle, Emitter, Manager};
use tauri_nspanel::{CollectionBehavior, ManagerExt, PanelBuilder, PanelLevel, StyleMask};

tauri_nspanel::tauri_panel!(panel!(TranslationPanel {
    config: { can_become_key_window: true, can_become_main_window: false, is_floating_panel: true }
}));

pub(super) fn hide(app: &AppHandle, label: &str) {
    if let Ok(panel) = app.get_webview_panel(label) {
        panel.hide();
    }
}

pub(super) fn mouse_passthrough(app: &AppHandle, label: &str, ignore: bool) -> AppResult<()> {
    let panel = app
        .get_webview_panel(label)
        .map_err(|_| AppError::external("selection:closed", "Selection panel no longer exists"))?;
    panel.set_ignores_mouse_events(ignore);
    Ok(())
}

pub(super) fn notify(app: &AppHandle, label: &str) -> AppResult<()> {
    if app.get_webview_window(label).is_none() {
        let store = app
            .config()
            .app
            .windows
            .iter()
            .find(|w| w.label == "main")
            .and_then(|w| w.data_store_identifier);
        let level = if label == PENDING_LABEL {
            // Keep the compact button clickable when it overlaps the result card.
            PanelLevel::Custom(PanelLevel::Floating.value() as i32 + 1)
        } else {
            debug_assert_eq!(label, LABEL);
            PanelLevel::Floating
        };
        PanelBuilder::<_, TranslationPanel>::new(app, label)
            .url(tauri::WebviewUrl::App("selection.html".into()))
            .level(level)
            .floating(true)
            .hides_on_deactivate(false)
            .becomes_key_only_if_needed(true)
            .collection_behavior(
                CollectionBehavior::new()
                    .can_join_all_spaces()
                    .full_screen_auxiliary(),
            )
            .style_mask(StyleMask::empty().nonactivating_panel())
            .transparent(true)
            .has_shadow(false)
            .with_window(move |builder| {
                // Wait for the WebView to acknowledge the selection before showing it.
                let builder = builder
                    .visible(false)
                    .focused(false)
                    .transparent(true)
                    .shadow(false)
                    .background_throttling(
                        tauri::utils::config::BackgroundThrottlingPolicy::Disabled,
                    )
                    .accept_first_mouse(true)
                    .decorations(false)
                    .resizable(false)
                    .inner_size(46., 46.);
                match store {
                    Some(id) => builder.data_store_identifier(id),
                    None => builder,
                }
            })
            .build()?;
    }
    app.emit_to(label, "selection://changed", ())?;
    Ok(())
}
