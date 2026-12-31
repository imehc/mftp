use super::prepare;

#[test]
fn window_chrome_preserves_identity_geometry_and_auxiliary_windows() {
    for source in [
        include_str!("../../tauri.conf.json"),
        include_str!("../../tauri.dev.conf.json"),
        include_str!("../../tauri.qa.conf.json"),
    ] {
        let mut config: tauri::Config = serde_json::from_str(source).expect("valid window config");
        let identifier = config.identifier.clone();
        let original = config.app.windows[0].clone();
        config.app.windows.push(tauri::utils::config::WindowConfig {
            label: "auxiliary".into(),
            ..Default::default()
        });
        let auxiliary = serde_json::to_value(&config.app.windows[1]).expect("serializable config");
        prepare(&mut config);
        prepare(&mut config);
        let main = &config.app.windows[0];
        assert_eq!(config.identifier, identifier);
        assert_eq!(main.title, original.title);
        assert_eq!((main.width, main.height), (original.width, original.height));
        assert_eq!(
            (main.min_width, main.min_height),
            (Some(880.0), Some(560.0))
        );
        assert_eq!((main.max_width, main.max_height), (None, None));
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
