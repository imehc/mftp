use super::*;
#[test]
fn only_the_first_clipboard_update_is_eligible_for_restoration() {
    let mut copy = CopyRevision::new(98);
    assert_eq!(copy.observe(98), Revision::Unchanged);
    assert_eq!(copy.observe(100), Revision::Copied);
    assert_eq!(copy.observe(100), Revision::Copied);
    assert_eq!(copy.observe(101), Revision::Replaced);
}
#[test]
fn sequence_numbers_can_wrap() {
    let mut copy = CopyRevision::new(u32::MAX);
    assert_eq!(copy.observe(1), Revision::Copied);
    assert_eq!(copy.observe(u32::MAX), Revision::Replaced);
}
