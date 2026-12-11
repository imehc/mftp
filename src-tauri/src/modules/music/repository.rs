use super::{invalid, model::*};
use crate::{error::AppResult, storage::Storage};
use rusqlite::{Connection, OptionalExtension, TransactionBehavior};
use serde::{de::DeserializeOwned, Serialize};

pub(crate) const MAX_TRACKS: usize = 1000;
pub(crate) const MAX_QUEUE: usize = MAX_TRACKS;

#[derive(Clone)]
pub(crate) struct MusicRepository(pub Storage);

pub(crate) fn validate_track(track: &MusicTrack) -> AppResult<()> {
    if track.video_id.len() != 12
        || !track.video_id.starts_with("BV")
        || !track.video_id.bytes().all(|b| b.is_ascii_alphanumeric())
        || track.part_id.len() > 24
        || !track.part_id.bytes().all(|b| b.is_ascii_digit())
        || !(1..=10000).contains(&track.page)
        || track.title.is_empty()
        || track.title.len() > 2000
        || track.creator.len() > 500
        || !track.duration_seconds.is_finite()
        || !(0.0..=604800.0).contains(&track.duration_seconds)
        || track.artwork_url.len() > 2048
        || (!track.artwork_url.is_empty() && !safe_artwork(&track.artwork_url))
    {
        return Err(invalid());
    }
    Ok(())
}

fn safe_artwork(value: &str) -> bool {
    url::Url::parse(value).is_ok_and(|url| {
        url.scheme() == "https"
            && url.username().is_empty()
            && url.password().is_none()
            && url
                .host_str()
                .is_some_and(|host| host.ends_with(".hdslb.com"))
            && url.query().is_none()
            && url.fragment().is_none()
    })
}

fn name(value: String) -> AppResult<String> {
    let value = value.trim().to_owned();
    if value.is_empty() || value.chars().count() > 80 {
        return Err(invalid());
    }
    Ok(value)
}

pub(crate) fn read<T: DeserializeOwned + Default>(conn: &Connection, key: &str) -> AppResult<T> {
    let raw: Option<String> = conn
        .query_row("SELECT value FROM music_data WHERE key=?1", [key], |r| {
            r.get(0)
        })
        .optional()?;
    match raw {
        Some(raw) => Ok(serde_json::from_str(&raw)?),
        None => Ok(T::default()),
    }
}

pub(crate) fn write(conn: &Connection, key: &str, value: &impl Serialize) -> AppResult<()> {
    let raw = serde_json::to_string(value)?;
    if raw.len() > 16 * 1024 * 1024 {
        return Err(invalid());
    }
    conn.execute("INSERT INTO music_data(key,value) VALUES(?1,?2) ON CONFLICT(key) DO UPDATE SET value=excluded.value", rusqlite::params![key,raw])?;
    Ok(())
}

pub(crate) fn reorder<T>(
    items: &mut [T],
    keys: &[String],
    key: impl Fn(&T) -> String,
) -> AppResult<()> {
    let unique: std::collections::HashSet<_> = keys.iter().collect();
    if keys.len() != items.len()
        || unique.len() != keys.len()
        || items.iter().any(|v| !unique.contains(&key(v)))
    {
        return Err(invalid());
    }
    items.sort_by_key(|v| keys.iter().position(|k| *k == key(v)));
    Ok(())
}

fn add(items: &mut Vec<MusicTrack>, track: MusicTrack) -> AppResult<()> {
    validate_track(&track)?;
    if items.iter().any(|v| v.key() == track.key()) {
        return Ok(());
    }
    if items.len() >= MAX_TRACKS {
        return Err(invalid());
    }
    items.push(track);
    Ok(())
}

pub(crate) fn validate_library(library: &MusicLibrary) -> AppResult<()> {
    if library.favorites.len() > MAX_TRACKS
        || library.playlists.len() > 100
        || library.history.len() > 500
        || library
            .playlists
            .iter()
            .map(|p| p.tracks.len())
            .sum::<usize>()
            > 10000
    {
        return Err(invalid());
    }
    for tracks in
        std::iter::once(&library.favorites).chain(library.playlists.iter().map(|p| &p.tracks))
    {
        if tracks.len() > MAX_TRACKS {
            return Err(invalid());
        }
        let mut seen = std::collections::HashSet::new();
        for track in tracks {
            validate_track(track)?;
            if !seen.insert(track.key()) {
                return Err(invalid());
            }
        }
    }
    let mut ids = std::collections::HashSet::new();
    for playlist in &library.playlists {
        name(playlist.name.clone())?;
        if uuid::Uuid::parse_str(&playlist.id).is_err() || !ids.insert(&playlist.id) {
            return Err(invalid());
        }
    }
    let mut seen = std::collections::HashSet::new();
    for entry in &library.history {
        validate_track(&entry.track)?;
        if !entry.played_at.is_finite() || entry.played_at < 0.0 || !seen.insert(entry.track.key())
        {
            return Err(invalid());
        }
    }
    Ok(())
}

impl MusicRepository {
    pub(crate) fn library(&self) -> AppResult<MusicLibrary> {
        read(&self.0.conn()?, "library")
    }

    pub(crate) fn mutate(&self, action: MusicLibraryAction) -> AppResult<MusicLibrary> {
        let mut connection = self.0.conn()?;
        let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let mut library: MusicLibrary = read(&tx, "library")?;
        match action {
            MusicLibraryAction::Favorite { track, favorite } => {
                validate_track(&track)?;
                if favorite {
                    add(&mut library.favorites, track)?;
                } else {
                    library.favorites.retain(|v| v.key() != track.key());
                }
            }
            MusicLibraryAction::FavoriteMany { tracks, favorite } => {
                if tracks.is_empty() || tracks.len() > MAX_TRACKS {
                    return Err(invalid());
                }
                if favorite {
                    for track in tracks {
                        add(&mut library.favorites, track)?;
                    }
                } else {
                    let mut remove_keys = std::collections::HashSet::with_capacity(tracks.len());
                    for track in tracks {
                        validate_track(&track)?;
                        remove_keys.insert(track.key());
                    }
                    library.favorites.retain(|v| !remove_keys.contains(&v.key()));
                }
            }
            MusicLibraryAction::CreatePlaylist { name: value } => {
                if library.playlists.len() >= 100 {
                    return Err(invalid());
                }
                library.playlists.push(MusicPlaylist {
                    id: uuid::Uuid::new_v4().to_string(),
                    name: name(value)?,
                    tracks: vec![],
                });
            }
            MusicLibraryAction::RemoveHistory { key } => {
                library.history.retain(|v| v.track.key() != key)
            }
            MusicLibraryAction::RemoveManyHistory { keys } => {
                if keys.is_empty() || keys.len() > MAX_TRACKS {
                    return Err(invalid());
                }
                let remove_keys: std::collections::HashSet<String> = keys.into_iter().collect();
                library
                    .history
                    .retain(|v| !remove_keys.contains(&v.track.key()));
            }
            MusicLibraryAction::ClearHistory => library.history.clear(),
            MusicLibraryAction::DeletePlaylist { id } => library.playlists.retain(|p| p.id != id),
            action => {
                let id = match &action {
                    MusicLibraryAction::RenamePlaylist { id, .. }
                    | MusicLibraryAction::AddToPlaylist { id, .. }
                    | MusicLibraryAction::AddManyToPlaylist { id, .. }
                    | MusicLibraryAction::RemoveFromPlaylist { id, .. }
                    | MusicLibraryAction::RemoveManyFromPlaylist { id, .. }
                    | MusicLibraryAction::ReorderPlaylist { id, .. } => id,
                    _ => return Err(invalid()),
                };
                let playlist = library
                    .playlists
                    .iter_mut()
                    .find(|p| p.id == *id)
                    .ok_or_else(invalid)?;
                match action {
                    MusicLibraryAction::RenamePlaylist { name: value, .. } => {
                        playlist.name = name(value)?
                    }
                    MusicLibraryAction::AddToPlaylist { track, .. } => {
                        add(&mut playlist.tracks, track)?
                    }
                    MusicLibraryAction::AddManyToPlaylist { tracks, .. } => {
                        if tracks.is_empty() || tracks.len() > MAX_TRACKS {
                            return Err(invalid());
                        }
                        for track in tracks {
                            add(&mut playlist.tracks, track)?;
                        }
                    }
                    MusicLibraryAction::RemoveFromPlaylist { key, .. } => {
                        playlist.tracks.retain(|v| v.key() != key)
                    }
                    MusicLibraryAction::RemoveManyFromPlaylist { keys, .. } => {
                        if keys.is_empty() || keys.len() > MAX_TRACKS {
                            return Err(invalid());
                        }
                        let remove_keys: std::collections::HashSet<String> =
                            keys.into_iter().collect();
                        playlist
                            .tracks
                            .retain(|v| !remove_keys.contains(&v.key()));
                    }
                    MusicLibraryAction::ReorderPlaylist { keys, .. } => {
                        reorder(&mut playlist.tracks, &keys, MusicTrack::key)?
                    }
                    _ => return Err(invalid()),
                }
            }
        }
        validate_library(&library)?;
        write(&tx, "library", &library)?;
        tx.commit()?;
        Ok(library)
    }

    pub(crate) fn played(&self, track: MusicTrack) -> AppResult<()> {
        let mut connection = self.0.conn()?;
        let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let mut library: MusicLibrary = read(&tx, "library")?;
        let count = library
            .history
            .iter()
            .find(|v| v.track.key() == track.key())
            .map_or(0, |v| v.play_count);
        library.history.retain(|v| v.track.key() != track.key());
        library.history.insert(
            0,
            MusicHistory {
                track,
                played_at: crate::storage::now_ms() as f64,
                play_count: count.saturating_add(1),
            },
        );
        library.history.truncate(500);
        write(&tx, "library", &library)?;
        tx.commit()?;
        Ok(())
    }

    pub(crate) fn restore(&self) -> AppResult<MusicSnapshot> {
        let mut state: MusicSnapshot = read(&self.0.conn()?, "session")?;
        if state.queue.len() > MAX_QUEUE || !state.position.is_finite() {
            return Err(invalid());
        }
        for entry in &state.queue {
            validate_track(&entry.track)?;
        }
        let current_key = state
            .queue
            .iter()
            .find(|entry| Some(&entry.id) == state.current_id.as_ref())
            .map(|entry| entry.track.key());
        let mut seen = std::collections::HashSet::new();
        state.queue.retain(|entry| seen.insert(entry.track.key()));
        if let Some(key) = current_key {
            state.current_id = state
                .queue
                .iter()
                .find(|entry| entry.track.key() == key)
                .map(|entry| entry.id.clone());
        }
        state.status = if state.queue.is_empty() {
            MusicStatus::Idle
        } else {
            MusicStatus::Paused
        };
        state.error = None;
        state.sleep_timer = None;
        state.volume = if state.volume.is_finite() {
            state.volume.clamp(0.0, 1.0)
        } else {
            1.0
        };
        if !state
            .queue
            .iter()
            .any(|e| Some(&e.id) == state.current_id.as_ref())
        {
            state.current_id = state.queue.first().map(|e| e.id.clone());
        }
        Ok(state)
    }

    pub(crate) fn save(&self, state: &MusicSnapshot) -> AppResult<()> {
        write(&self.0.conn()?, "session", state)
    }
}

pub(crate) use super::import::import;

#[cfg(test)]
#[path = "repository_tests.rs"]
mod tests;
