use super::{normalize, SELECTION_LIMIT_BYTES};

#[test]
fn trims_selection_text() {
    assert_eq!(normalize("  hello\n"), Some("hello"));
}

#[test]
fn rejects_empty_selection_text() {
    assert_eq!(normalize(" \n\t"), None);
}

#[test]
fn rejects_nul_selection_text() {
    assert_eq!(normalize("hello\0world"), None);
}

#[test]
fn enforces_utf8_byte_limit() {
    let text = "中".repeat(SELECTION_LIMIT_BYTES / "中".len() + 1);
    assert!(normalize(&text).is_none());
}
