use super::*;

fn track(page: u32) -> MusicTrack {
    MusicTrack {
        source: MusicSource::Bilibili,
        video_id: "BV1xx411c7mD".into(),
        part_id: String::new(),
        title: "Song".into(),
        creator: "Artist".into(),
        artwork_url: String::new(),
        duration_seconds: 120.0,
        page,
    }
}

#[test]
fn repeated_play_reuses_entry_and_parts_remain_distinct() {
    let mut state = MusicSnapshot::default();
    let first = enqueue(&mut state, vec![track(1), track(1)], MusicEnqueueMode::Play)
        .expect("enqueue")
        .expect("play");
    assert_eq!(state.queue.len(), 1);
    assert_eq!(
        enqueue(&mut state, vec![track(1)], MusicEnqueueMode::Play).expect("repeat"),
        Some(first)
    );
    enqueue(
        &mut state,
        vec![track(1), track(2)],
        MusicEnqueueMode::Append,
    )
    .expect("append");
    assert_eq!(state.queue.len(), 2);
}

#[test]
fn next_moves_existing_song_without_duplicating_current() {
    let mut state = MusicSnapshot::default();
    enqueue(
        &mut state,
        vec![track(1), track(2), track(3)],
        MusicEnqueueMode::Replace,
    )
    .expect("replace");
    let id = state.queue[2].id.clone();
    enqueue(
        &mut state,
        vec![track(1), track(3), track(3)],
        MusicEnqueueMode::Next,
    )
    .expect("next");
    assert_eq!(state.queue.len(), 3);
    assert_eq!(state.queue[1].id, id);
    assert_eq!(state.queue[2].track.page, 2);
}

#[test]
fn duplicate_append_succeeds_at_capacity_and_invalid_input_is_atomic() {
    let mut state = MusicSnapshot::default();
    enqueue(
        &mut state,
        (1..=MAX_QUEUE as u32).map(track).collect(),
        MusicEnqueueMode::Replace,
    )
    .expect("fill");
    enqueue(&mut state, vec![track(1)], MusicEnqueueMode::Append).expect("duplicate");
    let before = serde_json::to_value(&state).expect("before");
    assert!(enqueue(
        &mut state,
        vec![track(MAX_QUEUE as u32 + 1)],
        MusicEnqueueMode::Append
    )
    .is_err());
    assert_eq!(serde_json::to_value(&state).expect("after"), before);
}
