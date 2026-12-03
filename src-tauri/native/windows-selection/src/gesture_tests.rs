use super::*;

#[test]
fn drag_requires_a_press_and_a_release_beyond_click_jitter() {
    let (mut gestures, now, timeout) = (
        Gestures::default(),
        Instant::now(),
        Duration::from_millis(300),
    );
    let mut sample = |point, down| gestures.update(point, down, false, now, timeout);
    assert_eq!(sample((20, 10), false), None);
    assert_eq!(sample((20, 10), true), Some(Gesture::Begin));
    assert_eq!(sample((21, 9), false), None);
    assert_eq!(sample((100, 20), true), Some(Gesture::Begin));
    assert_eq!(sample((10, 20), true), None);
    assert_eq!(sample((10, 20), false), Some(Gesture::Mouse));
}

#[test]
fn double_click_requires_the_same_position_within_the_system_interval() {
    let mut gestures = Gestures::default();
    let now = Instant::now();
    let timeout = Duration::from_millis(300);
    let mut click = |x, ms| {
        let at = now + Duration::from_millis(ms);
        gestures.update((x, 12), true, false, at, timeout);
        gestures.update((x, 12), false, false, at, timeout)
    };
    assert_eq!(click(10, 0), None);
    assert_eq!(click(10, 301), None);
    assert_eq!(click(40, 400), None);
    assert_eq!(click(41, 520), Some(Gesture::Mouse));
}

#[test]
fn navigation_chord_reads_once_after_release() {
    let mut gestures = Gestures::default();
    let mut step = |nav| {
        gestures.update(
            (0, 0),
            false,
            nav,
            Instant::now(),
            Duration::from_millis(300),
        )
    };
    assert_eq!(step(true), Some(Gesture::Begin));
    assert_eq!(step(true), None);
    assert_eq!(step(false), Some(Gesture::Keyboard));
    assert_eq!(step(false), None);
}
