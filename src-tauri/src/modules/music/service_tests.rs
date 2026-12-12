use super::actions::queue_capabilities;
use super::*;

fn queue() -> MusicSnapshot {
    let track = MusicTrack {
        source: MusicSource::Bilibili,
        video_id: "BV1xx411c7mD".into(),
        part_id: String::new(),
        title: "Title".into(),
        creator: "UP".into(),
        artwork_url: String::new(),
        duration_seconds: 120.0,
        page: 1,
    };
    MusicSnapshot {
        queue: (0..3)
            .map(|i| MusicQueueEntry {
                id: i.to_string(),
                track: track.clone(),
            })
            .collect(),
        current_id: Some("2".into()),
        ..Default::default()
    }
}

#[test]
fn modes_respect_end_repeat_and_manual_skip() {
    let mut state = queue();
    assert_eq!(next_index(&state, false, true), None);
    state.mode = MusicMode::Loop;
    assert_eq!(next_index(&state, false, true), Some(0));
    state.mode = MusicMode::RepeatOne;
    assert_eq!(next_index(&state, false, true), Some(2));
    assert_eq!(next_index(&state, false, false), None);
    state.mode = MusicMode::Shuffle;
    for _ in 0..100 {
        assert_ne!(next_index(&state, false, true), Some(2));
    }
    state.current_id = None;
    assert_eq!(next_index(&state, false, true), None);
}

#[test]
fn queue_capabilities_reflect_position_and_mode() {
    let mut state = queue();
    // Last item in sequence mode: can go previous, cannot go next.
    let last_seq = queue_capabilities(&state);
    assert!(last_seq.can_previous);
    assert!(!last_seq.can_next);
    assert_eq!(last_seq.queue_index, 2);
    assert_eq!(last_seq.queue_count, 3);

    // Middle item in sequence mode: both previous and next enabled.
    state.current_id = Some("1".into());
    let mid_seq = queue_capabilities(&state);
    assert!(mid_seq.can_previous);
    assert!(mid_seq.can_next);
    assert_eq!(mid_seq.queue_index, 1);

    // Last item in loop mode: wraps around so next is enabled.
    state.current_id = Some("2".into());
    state.mode = MusicMode::Loop;
    let last_loop = queue_capabilities(&state);
    assert!(last_loop.can_previous);
    assert!(last_loop.can_next);

    // Empty queue: both disabled.
    state.queue.clear();
    state.current_id = None;
    let empty = queue_capabilities(&state);
    assert!(!empty.can_previous);
    assert!(!empty.can_next);
    assert_eq!(empty.queue_count, 0);
}
