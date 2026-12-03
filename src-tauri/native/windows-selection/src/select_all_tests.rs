use super::*;

#[test]
fn a_chord_completed_between_samples_is_taken_once() {
    let now = Instant::now();
    let mut pending = SelectAll::default();
    pending.press(1, now);
    let first_sample = now + Duration::from_millis(16);
    assert!(pending.take(1, first_sample, || false));
    assert!(!pending.take(1, first_sample, || false));
}

#[test]
fn selection_waits_for_both_keys_to_be_released() {
    let now = Instant::now();
    let mut pending = SelectAll::default();
    pending.press(1, now);
    assert!(!pending.take(1, now, || true));
    assert!(pending.take(1, now, || false));
}

#[test]
fn changing_foreground_discards_the_previous_selection() {
    let now = Instant::now();
    let mut pending = SelectAll::default();
    pending.press(1, now);
    assert!(!pending.take(2, now, || false));
    assert!(!pending.take(1, now, || false));
}

#[test]
fn an_expired_chord_cannot_open_the_selection() {
    let now = Instant::now();
    let mut pending = SelectAll::default();
    pending.press(1, now);
    assert!(!pending.take(1, now + Duration::from_secs(2), || false));
}
