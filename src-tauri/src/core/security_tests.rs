use super::constant_time_eq;

#[test]
fn constant_time_eq_matches_identical_slices_and_rejects_differences() {
    assert!(constant_time_eq(b"", b""));
    assert!(constant_time_eq(b"123456", b"123456"));
    assert!(!constant_time_eq(b"123456", b"123457"));
    assert!(!constant_time_eq(b"123456", b"12345"));
    assert!(!constant_time_eq(b"12345", b"123456"));
    assert!(!constant_time_eq(b"", b"a"));
}
