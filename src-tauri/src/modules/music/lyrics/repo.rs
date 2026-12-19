use super::super::{
    assets::validate_track_key,
    invalid,
    model::{MusicLyrics, MusicLyricsSaveInput, MusicLyricsSource},
};
use crate::{
    error::{AppError, AppResult},
    storage::{now_ms, Storage},
};
use rusqlite::{params, OptionalExtension};

const MAX_LYRICS_BYTES: usize = 200 * 1024;
const MAX_META_CHARS: usize = 200;
const MIN_OFFSET_MS: i32 = -30_000;
const MAX_OFFSET_MS: i32 = 30_000;

#[derive(Clone)]
pub(crate) struct MusicLyricsRepository(pub Storage);

fn source_to_str(source: MusicLyricsSource) -> &'static str {
    match source {
        MusicLyricsSource::Lrclib => "lrclib",
        MusicLyricsSource::Manual => "manual",
        MusicLyricsSource::None => "none",
    }
}

fn str_to_source(raw: &str) -> MusicLyricsSource {
    match raw {
        "lrclib" => MusicLyricsSource::Lrclib,
        "manual" => MusicLyricsSource::Manual,
        _ => MusicLyricsSource::None,
    }
}

fn normalize_text(raw: Option<String>, max_bytes: usize) -> AppResult<Option<String>> {
    let Some(value) = raw else {
        return Ok(None);
    };
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return Ok(None);
    }
    if trimmed.len() > max_bytes {
        return Err(AppError::external(
            "music:lyrics_too_large",
            "Lyrics payload exceeds limit",
        ));
    }
    Ok(Some(trimmed.to_owned()))
}

fn normalize_meta(raw: Option<String>) -> Option<String> {
    raw.and_then(|v| {
        let trimmed = v.trim();
        if trimmed.is_empty() {
            None
        } else {
            Some(trimmed.chars().take(MAX_META_CHARS).collect())
        }
    })
}

struct LyricsRow {
    synced_lyrics: Option<String>,
    plain_lyrics: Option<String>,
    source: String,
    matched_title: Option<String>,
    matched_artist: Option<String>,
    offset_ms: i64,
    updated_at: i64,
}

impl MusicLyricsRepository {
    pub(crate) fn get(&self, key: &str) -> AppResult<Option<MusicLyrics>> {
        validate_track_key(key)?;
        let conn = self.0.conn()?;
        let row: Option<LyricsRow> = conn
            .query_row(
                "SELECT synced_lyrics, plain_lyrics, source, matched_title, matched_artist, offset_ms, updated_at
                 FROM music_lyrics WHERE track_key=?1",
                [key],
                |row| {
                    Ok(LyricsRow {
                        synced_lyrics: row.get(0)?,
                        plain_lyrics: row.get(1)?,
                        source: row.get(2)?,
                        matched_title: row.get(3)?,
                        matched_artist: row.get(4)?,
                        offset_ms: row.get(5)?,
                        updated_at: row.get(6)?,
                    })
                },
            )
            .optional()?;
        Ok(row.map(|r| MusicLyrics {
            track_key: key.to_owned(),
            synced_lyrics: r.synced_lyrics,
            plain_lyrics: r.plain_lyrics,
            source: str_to_source(&r.source),
            matched_title: r.matched_title,
            matched_artist: r.matched_artist,
            offset_ms: (r.offset_ms as i32).clamp(MIN_OFFSET_MS, MAX_OFFSET_MS),
            updated_at: r.updated_at as f64,
        }))
    }

    pub(crate) fn save(&self, input: MusicLyricsSaveInput) -> AppResult<MusicLyrics> {
        validate_track_key(&input.key)?;
        let synced_lyrics = normalize_text(input.synced_lyrics, MAX_LYRICS_BYTES)?;
        let plain_lyrics = normalize_text(input.plain_lyrics, MAX_LYRICS_BYTES)?;
        if input.source != MusicLyricsSource::None
            && synced_lyrics.is_none()
            && plain_lyrics.is_none()
        {
            return Err(invalid());
        }
        let matched_title = normalize_meta(input.matched_title);
        let matched_artist = normalize_meta(input.matched_artist);
        let offset_ms = input
            .offset_ms
            .unwrap_or(0)
            .clamp(MIN_OFFSET_MS, MAX_OFFSET_MS);
        let now = now_ms();
        let conn = self.0.conn()?;
        conn.execute(
            "INSERT INTO music_lyrics(track_key, synced_lyrics, plain_lyrics, source, matched_title, matched_artist, offset_ms, updated_at)
             VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
             ON CONFLICT(track_key) DO UPDATE SET
                synced_lyrics = excluded.synced_lyrics,
                plain_lyrics = excluded.plain_lyrics,
                source = excluded.source,
                matched_title = excluded.matched_title,
                matched_artist = excluded.matched_artist,
                offset_ms = excluded.offset_ms,
                updated_at = excluded.updated_at",
            params![
                input.key,
                synced_lyrics,
                plain_lyrics,
                source_to_str(input.source),
                matched_title,
                matched_artist,
                i64::from(offset_ms),
                now
            ],
        )?;
        Ok(MusicLyrics {
            track_key: input.key,
            synced_lyrics,
            plain_lyrics,
            source: input.source,
            matched_title,
            matched_artist,
            offset_ms,
            updated_at: now as f64,
        })
    }

    pub(crate) fn clear_negative_cache(&self, key: &str) -> AppResult<()> {
        if validate_track_key(key).is_err() {
            return Ok(());
        }
        let conn = self.0.conn()?;
        conn.execute(
            "DELETE FROM music_lyrics WHERE track_key=?1 AND source='none'",
            [key],
        )?;
        Ok(())
    }

    pub(crate) fn delete(&self, key: &str) -> AppResult<()> {
        validate_track_key(key)?;
        let conn = self.0.conn()?;
        conn.execute("DELETE FROM music_lyrics WHERE track_key=?1", [key])?;
        Ok(())
    }
}
