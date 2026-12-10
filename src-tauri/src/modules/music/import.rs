use super::{
    model::*,
    repository::{read, validate_library, write},
};
use crate::{error::AppResult, models::ImportMode};
use rusqlite::Connection;
use std::collections::HashSet;

pub(crate) fn import(
    conn: &Connection,
    value: &serde_json::Value,
    mode: ImportMode,
) -> AppResult<(u32, u32)> {
    let mut incoming: MusicLibrary = serde_json::from_value(value.clone())?;
    // Older exports may contain repeated songs. Keep their first ordering.
    deduplicate(&mut incoming.favorites);
    for playlist in &mut incoming.playlists {
        deduplicate(&mut playlist.tracks);
    }
    let mut history_keys = HashSet::new();
    incoming
        .history
        .sort_by(|a, b| b.played_at.total_cmp(&a.played_at));
    incoming
        .history
        .retain(|entry| history_keys.insert(entry.track.key()));
    validate_library(&incoming)?;
    let mut library: MusicLibrary = if mode == ImportMode::Overwrite {
        MusicLibrary::default()
    } else {
        read(conn, "library")?
    };
    let (mut inserted, mut updated) = (0, 0);
    for track in incoming.favorites {
        if let Some(existing) = library
            .favorites
            .iter_mut()
            .find(|v| v.key() == track.key())
        {
            if mode == ImportMode::Merge && *existing != track {
                *existing = track;
                updated += 1;
            }
        } else {
            library.favorites.push(track);
            inserted += 1;
        }
    }
    for mut playlist in incoming.playlists {
        if mode == ImportMode::Append {
            playlist.id = uuid::Uuid::new_v4().to_string();
        }
        if let Some(existing) = library.playlists.iter_mut().find(|p| p.id == playlist.id) {
            let before = existing.clone();
            existing.name = playlist.name;
            for track in playlist.tracks {
                if let Some(item) = existing.tracks.iter_mut().find(|v| v.key() == track.key()) {
                    *item = track;
                } else {
                    existing.tracks.push(track);
                }
            }
            if serde_json::to_value(&before)? != serde_json::to_value(&*existing)? {
                updated += 1;
            }
        } else {
            library.playlists.push(playlist);
            inserted += 1;
        }
    }
    for entry in incoming.history {
        if let Some(existing) = library
            .history
            .iter_mut()
            .find(|v| v.track.key() == entry.track.key())
        {
            // Reimporting the same backup must not inflate play counts.
            if mode == ImportMode::Merge {
                let changed =
                    entry.played_at > existing.played_at || entry.play_count > existing.play_count;
                if entry.played_at > existing.played_at {
                    existing.track = entry.track;
                    existing.played_at = entry.played_at;
                }
                existing.play_count = existing.play_count.max(entry.play_count);
                if changed {
                    updated += 1;
                }
            }
        } else {
            library.history.push(entry);
            inserted += 1;
        }
    }
    library
        .history
        .sort_by(|a, b| b.played_at.total_cmp(&a.played_at));
    library.history.truncate(500);
    validate_library(&library)?;
    write(conn, "library", &library)?;
    Ok((inserted, updated))
}

fn deduplicate(tracks: &mut Vec<MusicTrack>) {
    let mut seen = HashSet::new();
    tracks.retain(|track| seen.insert(track.key()));
}
