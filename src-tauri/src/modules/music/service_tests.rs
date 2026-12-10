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
