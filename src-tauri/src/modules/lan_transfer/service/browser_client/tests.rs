use super::{BROWSER_CSS, BROWSER_HTML, BROWSER_JS};

#[test]
fn browser_download_uses_native_navigation_without_zip_or_blob() {
    assert!(BROWSER_JS.contains("link.href = url"));
    assert!(!BROWSER_JS.contains("download-zip"));
    assert!(!BROWSER_JS.contains("new Blob"));
    assert!(!BROWSER_JS.contains("webkitdirectory"));
    assert!(BROWSER_HTML.contains("id=\"dropzone\""));
    assert!(BROWSER_JS.contains("input.addEventListener('change'"));
    assert!(!BROWSER_HTML.contains("id=\"upload-files\""));
}

#[test]
fn browser_extracts_confirmation_code_from_url_and_cleans_history() {
    assert!(BROWSER_JS.contains("extractUrlParams"));
    assert!(BROWSER_JS.contains("window.location.hash"));
    assert!(BROWSER_JS.contains("window.history.replaceState"));
}

#[test]
fn browser_supports_app_themes_and_color_mode_toggle() {
    assert!(BROWSER_CSS.contains("data-theme=\"paper\""));
    assert!(BROWSER_CSS.contains("data-theme=\"nordic\""));
    assert!(BROWSER_CSS.contains("data-theme=\"contrast\""));
    assert!(BROWSER_CSS.contains("data-mode=\"dark\""));
    assert_eq!(BROWSER_CSS.matches("data-theme=\"aurora\"").count(), 3);
    assert!(BROWSER_JS.contains("'aurora'"));
    assert!(BROWSER_JS.contains("aurora: '极光'"));
    assert!(BROWSER_HTML.contains("id=\"theme-toggle\""));
    assert!(BROWSER_HTML.contains("id=\"mode-toggle\""));
    assert!(BROWSER_JS.contains("applyAppearance"));
    assert!(BROWSER_JS.contains("applyServerAppearanceIfChanged"));
    assert!(BROWSER_JS.contains("syncSharesOnChange"));
}

#[test]
fn browser_uses_custom_conflict_dialog_instead_of_native_prompt() {
    assert!(BROWSER_HTML.contains("id=\"conflict-dialog\""));
    assert!(BROWSER_HTML.contains("id=\"conflict-name-input\""));
    assert!(BROWSER_JS.contains("askConflictChoice"));
    assert!(BROWSER_JS.contains("savedName"));
    assert!(!BROWSER_JS.contains("window.prompt"));
}
