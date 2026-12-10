use super::{clipboard_is_text, decode, selected_range, Text};

#[test]
fn copying_requires_a_verified_nonempty_range() {
    assert!(selected_range(true, 0, 4));
    for (success, start, end) in [
        (false, 0, 4),
        (true, 3, 3),
        (true, 4, 2),
        (true, 0, u32::MAX),
    ] {
        assert!(!selected_range(success, start, end));
    }
}

#[test]
fn objects_cannot_supply_text_even_with_a_unicode_representation() {
    assert!(clipboard_is_text(true, false));
    assert!(!clipboard_is_text(true, true));
    assert!(!clipboard_is_text(false, false));
}

#[test]
fn empty_and_nontext_selections_never_become_candidates() {
    for text in [
        "",
        " \n\t",
        "\u{200b}\u{feff}",
        "\u{fffc}",
        "🐱★！？",
        "\u{1}\u{2}",
    ] {
        assert_eq!(decode(&text.encode_utf16().collect::<Vec<_>>(), 32), None);
    }
    assert_eq!(decode(&[b' ' as u16; 40], 32), None);
    assert_eq!(decode(&[0xfffc; 40], 32), None);
}

#[test]
fn text_is_preserved_and_only_verified_text_can_be_oversized() {
    for text in [
        "hello",
        "连接超时",
        "こんにちは",
        "مرحبا",
        "123",
        "text 🐱\nnext",
    ] {
        assert_eq!(
            decode(&text.encode_utf16().collect::<Vec<_>>(), 64),
            Some(Text::Value(text.into()))
        );
    }
    assert_eq!(decode(&[b'a' as u16; 33], 32), Some(Text::Oversized));
    assert_eq!(decode(&[0x8bd1; 12], 32), Some(Text::Oversized));
    assert_eq!(decode(&[b'a' as u16, 0xd83d], 1), Some(Text::Oversized));
    assert_eq!(decode(&[0xd83d], 32), None);
    assert_eq!(decode(&[b'a' as u16, 0, b'b' as u16], 32), None);
}
