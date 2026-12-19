use super::*;

#[test]
fn progress_flood_preserves_terminal_events_and_latest_tick() {
    let mut inbox = NativeInbox::default();
    for position in 0..1000 {
        inbox.push(NativeEvent::state(1, "playing", position as f64, 1000.0));
    }
    inbox.push(NativeEvent::state(1, "ended", 1000.0, 1000.0));
    let events = inbox.drain();
    assert_eq!(events.len(), 2);
    assert_eq!(events[0].position, 999.0);
    assert_eq!(events[1].event, "ended");
    assert!(inbox.drain().is_empty());
}
