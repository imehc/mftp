use super::super::{
    invalid,
    model::*,
    repository::{validate_track, MAX_QUEUE},
};
use crate::error::AppResult;
use std::collections::HashSet;

/// Keep the resolved entry identity when a song is queued again.
pub(super) fn enqueue(
    state: &mut MusicSnapshot,
    tracks: Vec<MusicTrack>,
    mode: MusicEnqueueMode,
) -> AppResult<Option<String>> {
    if tracks.is_empty() || tracks.len() > MAX_QUEUE {
        return Err(invalid());
    }
    let mut seen = HashSet::new();
    let mut incoming = Vec::new();
    for track in tracks {
        validate_track(&track)?;
        if seen.insert(track.key()) {
            incoming.push(
                state
                    .queue
                    .iter()
                    .find(|entry| entry.track.key() == track.key())
                    .cloned()
                    .unwrap_or_else(|| MusicQueueEntry {
                        id: uuid::Uuid::new_v4().to_string(),
                        track,
                    }),
            );
        }
    }
    let first = incoming[0].id.clone();
    let mut queue = state.queue.clone();
    match mode {
        MusicEnqueueMode::Replace => queue = incoming,
        MusicEnqueueMode::Append => {
            for entry in incoming {
                if !queue
                    .iter()
                    .any(|item| item.track.key() == entry.track.key())
                {
                    queue.push(entry);
                }
            }
        }
        MusicEnqueueMode::Play | MusicEnqueueMode::Next => {
            // The current item anchors insertion even when it is among the input.
            incoming.retain(|entry| Some(&entry.id) != state.current_id.as_ref());
            let moving: HashSet<_> = incoming.iter().map(|entry| entry.id.clone()).collect();
            queue.retain(|entry| !moving.contains(&entry.id));
            let index = queue
                .iter()
                .position(|entry| Some(&entry.id) == state.current_id.as_ref())
                .map_or(queue.len(), |i| i + 1);
            queue.splice(index..index, incoming);
        }
    }
    if queue.len() > MAX_QUEUE {
        return Err(invalid());
    }
    state.queue = queue;
    if state.current_id.is_none() {
        state.current_id = state.queue.first().map(|entry| entry.id.clone());
    }
    Ok(matches!(mode, MusicEnqueueMode::Play | MusicEnqueueMode::Replace).then_some(first))
}

#[cfg(test)]
#[path = "queue_tests.rs"]
mod tests;
