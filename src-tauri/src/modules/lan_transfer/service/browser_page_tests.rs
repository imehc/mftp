use super::browser_home;
use crate::modules::lan_transfer::service::LanAppearance;

#[test]
fn renders_hosted_assets_and_escapes_dynamic_values() {
    let appearance = LanAppearance {
        theme: "paper".into(),
        mode: "dark".into(),
        version: 3,
    };
    let html = browser_home("<我的设备>", "code", &appearance);

    assert!(html.contains("&lt;我的设备&gt;"));
    assert!(html.contains("data-theme=\"paper\""));
    assert!(html.contains("data-mode=\"dark\""));
    assert!(html.contains("data-appearance-version=\"3\""));
    assert!(html.contains("href=\"/browser.css\""));
    assert!(html.contains("src=\"/browser.js\""));
    assert!(!html.contains("{{DEVICE_NAME}}"));
    assert!(!html.contains("{{AUTH_BLOCK}}"));
    assert!(!html.contains("<style>"));
    assert!(!html.contains("onclick="));
}
