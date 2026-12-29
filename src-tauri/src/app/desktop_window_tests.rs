use super::prepare;

#[test]
fn window_chrome_preserves_identity_geometry_and_auxiliary_windows() {
    for identifier in ["com.imehc.mftp", "com.imehc.mftp.dev", "com.imehc.mftp.qa"] {
        let mut config: tauri::Config = serde_json::from_value(serde_json::json!({
            "identifier": identifier,
            "app": { "windows": [
                { "label": "main", "title": "QA title", "width": 880, "height": 640 },
                { "label": "auxiliary", "decorations": true }
            ] }
        }))
        .expect("valid isolated window configuration");
        let auxiliary = serde_json::to_value(&config.app.windows[1]).expect("serializable config");
        prepare(&mut config);
        prepare(&mut config);
        let main = &config.app.windows[0];
        assert_eq!(config.identifier, identifier);
        assert_eq!(main.title, "QA title");
        assert_eq!((main.width, main.height), (880.0, 640.0));
        #[cfg(target_os = "macos")]
        {
            assert!(main.decorations);
            assert!(main.hidden_title);
            assert!(matches!(
                main.title_bar_style,
                tauri::TitleBarStyle::Overlay
            ));
            assert!(main.traffic_light_position.is_none());
        }
        #[cfg(not(target_os = "macos"))]
        assert!(!main.decorations);
        assert_eq!(
            serde_json::to_value(&config.app.windows[1]).expect("serializable config"),
            auxiliary
        );
    }
}
