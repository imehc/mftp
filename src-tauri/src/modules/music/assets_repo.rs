use super::{
    assets::{
        default_display_name, validate_display_name, validate_file_name, validate_track_key,
        verify_existing_file, MusicAssetPaths, MAX_CACHE_ENTRIES,
    },
    invalid,
    model::{MusicDownload, MusicDownloadsSnapshot, MusicTrack},
    repository::validate_track,
};
use crate::{
    error::{AppError, AppResult},
    storage::{now_ms, Storage},
};
use rusqlite::{params, OptionalExtension, TransactionBehavior};
use std::{cmp::Ordering, path::PathBuf};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum LocalAudioKind {
    Download,
    Cache,
}

#[derive(Clone, Debug)]
pub(crate) struct LocalAudio {
    pub path: PathBuf,
    pub kind: LocalAudioKind,
}

#[derive(Clone, Debug)]
pub(crate) struct StoredCache {
    pub file_name: String,
}

#[derive(Clone)]
pub(crate) struct MusicAssetRepository(pub Storage);

impl MusicAssetRepository {
    pub(crate) fn paths(&self) -> MusicAssetPaths {
        MusicAssetPaths::new(self.0.root_path().to_path_buf())
    }

    pub(crate) fn downloads_snapshot(&self) -> AppResult<MusicDownloadsSnapshot> {
        let conn = self.0.conn()?;
        let paths = self.paths();
        let mut stmt = conn.prepare(
            "SELECT track_json, display_name, file_name, size_bytes, downloaded_at, updated_at
             FROM music_downloads
             ORDER BY downloaded_at DESC, track_key ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, i64>(3)?,
                row.get::<_, i64>(4)?,
                row.get::<_, i64>(5)?,
            ))
        })?;
        let mut downloads = Vec::new();
        let mut downloads_bytes = 0u64;
        for row in rows {
            let (track_json, display_name, file_name, size_bytes, downloaded_at, updated_at) = row?;
            let path = paths.download_path(&file_name)?;
            let expected = size_bytes.max(0) as u64;
            let Some(actual) = verify_existing_file(&path, expected)? else {
                continue;
            };
            let track: MusicTrack = serde_json::from_str(&track_json)?;
            downloads_bytes = downloads_bytes.saturating_add(actual);
            downloads.push(MusicDownload {
                track,
                display_name,
                size_bytes: actual,
                downloaded_at: downloaded_at as f64,
                updated_at: updated_at as f64,
            });
        }
        let mut cache_stmt = conn.prepare(
            "SELECT track_key, file_name, size_bytes
             FROM music_cache
             ORDER BY last_used_at DESC, cached_at DESC, track_key ASC",
        )?;
        let cache_rows = cache_stmt.query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, i64>(2)?,
            ))
        })?;
        let mut cached_keys = Vec::new();
        let mut cache_bytes = 0u64;
        for row in cache_rows {
            let (key, file_name, size_bytes) = row?;
            let path = paths.cache_path(&file_name)?;
            let expected = size_bytes.max(0) as u64;
            let Some(actual) = verify_existing_file(&path, expected)? else {
                continue;
            };
            cache_bytes = cache_bytes.saturating_add(actual);
            cached_keys.push(key);
        }
        Ok(MusicDownloadsSnapshot {
            cache_count: cached_keys.len() as u32,
            downloads,
            cached_keys,
            cache_bytes,
            downloads_bytes,
        })
    }

    pub(crate) fn get_download(&self, key: &str) -> AppResult<Option<MusicDownload>> {
        validate_track_key(key)?;
        let conn = self.0.conn()?;
        let row: Option<(String, String, String, i64, i64, i64)> = conn
            .query_row(
                "SELECT track_json, display_name, file_name, size_bytes, downloaded_at, updated_at
                 FROM music_downloads WHERE track_key=?1",
                [key],
                |row| {
                    Ok((
                        row.get(0)?,
                        row.get(1)?,
                        row.get(2)?,
                        row.get(3)?,
                        row.get(4)?,
                        row.get(5)?,
                    ))
                },
            )
            .optional()?;
        let Some((track_json, display_name, file_name, size_bytes, downloaded_at, updated_at)) =
            row
        else {
            return Ok(None);
        };
        let path = self.paths().download_path(&file_name)?;
        let Some(actual) = verify_existing_file(&path, size_bytes.max(0) as u64)? else {
            return Ok(None);
        };
        let track: MusicTrack = serde_json::from_str(&track_json)?;
        Ok(Some(MusicDownload {
            track,
            display_name,
            size_bytes: actual,
            downloaded_at: downloaded_at as f64,
            updated_at: updated_at as f64,
        }))
    }

    pub(crate) fn display_name_for(&self, key: &str) -> AppResult<Option<String>> {
        if validate_track_key(key).is_err() {
            return Ok(None);
        }
        let conn = self.0.conn()?;
        let name: Option<String> = conn
            .query_row(
                "SELECT display_name FROM music_downloads WHERE track_key=?1",
                [key],
                |row| row.get(0),
            )
            .optional()?;
        Ok(name)
    }

    pub(crate) fn has_valid_cache(&self, key: &str) -> AppResult<Option<StoredCache>> {
        validate_track_key(key)?;
        let conn = self.0.conn()?;
        let row: Option<(String, String, i64)> = conn
            .query_row(
                "SELECT track_json, file_name, size_bytes FROM music_cache WHERE track_key=?1",
                [key],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .optional()?;
        let Some((_, file_name, size_bytes)) = row else {
            return Ok(None);
        };
        let path = self.paths().cache_path(&file_name)?;
        if verify_existing_file(&path, size_bytes.max(0) as u64)?.is_none() {
            return Ok(None);
        }
        Ok(Some(StoredCache { file_name }))
    }

    /// Resolves local audio by priority: downloaded file -> complete cache file.
    /// Refreshes LRU timestamp when returning a cached file.
    pub(crate) fn resolve_local_audio(&self, key: &str) -> AppResult<Option<LocalAudio>> {
        validate_track_key(key)?;
        let paths = self.paths();
        let conn = self.0.conn()?;
        let downloaded: Option<(String, i64)> = conn
            .query_row(
                "SELECT file_name, size_bytes FROM music_downloads WHERE track_key=?1",
                [key],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .optional()?;
        if let Some((file_name, size_bytes)) = downloaded {
            let path = paths.download_path(&file_name)?;
            if verify_existing_file(&path, size_bytes.max(0) as u64)?.is_some() {
                return Ok(Some(LocalAudio {
                    path,
                    kind: LocalAudioKind::Download,
                }));
            }
        }
        let cached: Option<(String, i64)> = conn
            .query_row(
                "SELECT file_name, size_bytes FROM music_cache WHERE track_key=?1",
                [key],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .optional()?;
        if let Some((file_name, size_bytes)) = cached {
            let path = paths.cache_path(&file_name)?;
            if verify_existing_file(&path, size_bytes.max(0) as u64)?.is_some() {
                let _ = conn.execute(
                    "UPDATE music_cache SET last_used_at=?1 WHERE track_key=?2",
                    params![now_ms(), key],
                );
                return Ok(Some(LocalAudio {
                    path,
                    kind: LocalAudioKind::Cache,
                }));
            }
        }
        Ok(None)
    }

    pub(crate) fn upsert_download(
        &self,
        track: &MusicTrack,
        display_name: Option<String>,
        file_name: &str,
        size_bytes: u64,
    ) -> AppResult<MusicDownload> {
        validate_track(track)?;
        validate_file_name(file_name)?;
        let key = track.key();
        let now = now_ms();
        let track_json = serde_json::to_string(track)?;
        let mut conn = self.0.conn()?;
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let existing: Option<(String, i64)> = tx
            .query_row(
                "SELECT display_name, downloaded_at FROM music_downloads WHERE track_key=?1",
                [&key],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .optional()?;
        let final_name = match display_name {
            Some(name) => validate_display_name(&name)?,
            None => existing
                .as_ref()
                .map(|(existing_name, _)| existing_name.clone())
                .unwrap_or_else(|| default_display_name(&track.title)),
        };
        let downloaded_at = existing.map_or(now, |(_, created)| created);
        tx.execute(
            "INSERT INTO music_downloads(track_key, track_json, display_name, file_name, size_bytes, downloaded_at, updated_at)
             VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7)
             ON CONFLICT(track_key) DO UPDATE SET
                track_json = excluded.track_json,
                display_name = excluded.display_name,
                file_name = excluded.file_name,
                size_bytes = excluded.size_bytes,
                updated_at = excluded.updated_at",
            params![
                key,
                track_json,
                final_name,
                file_name,
                size_bytes as i64,
                downloaded_at,
                now
            ],
        )?;
        // Once permanently downloaded, remove duplicate cache index entry.
        tx.execute("DELETE FROM music_cache WHERE track_key=?1", [&key])?;
        tx.commit()?;
        Ok(MusicDownload {
            track: track.clone(),
            display_name: final_name,
            size_bytes,
            downloaded_at: downloaded_at as f64,
            updated_at: now as f64,
        })
    }

    pub(crate) fn rename_download(&self, key: &str, name: &str) -> AppResult<MusicDownload> {
        validate_track_key(key)?;
        let display_name = validate_display_name(name)?;
        let now = now_ms();
        let mut conn = self.0.conn()?;
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let row: Option<(String, String, i64, i64)> = tx
            .query_row(
                "SELECT track_json, file_name, size_bytes, downloaded_at
                 FROM music_downloads WHERE track_key=?1",
                [key],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
            )
            .optional()?;
        let Some((track_json, file_name, size_bytes, downloaded_at)) = row else {
            return Err(AppError::external(
                "music:not_found",
                "Downloaded song not found",
            ));
        };
        let path = self.paths().download_path(&file_name)?;
        let actual = verify_existing_file(&path, size_bytes.max(0) as u64)?.ok_or_else(|| {
            AppError::external("music:not_found", "Downloaded song file is missing")
        })?;
        tx.execute(
            "UPDATE music_downloads SET display_name=?1, updated_at=?2 WHERE track_key=?3",
            params![display_name, now, key],
        )?;
        tx.commit()?;
        let track: MusicTrack = serde_json::from_str(&track_json)?;
        Ok(MusicDownload {
            track,
            display_name,
            size_bytes: actual,
            downloaded_at: downloaded_at as f64,
            updated_at: now as f64,
        })
    }

    pub(crate) fn delete_downloads(&self, keys: &[String]) -> AppResult<Vec<PathBuf>> {
        if keys.is_empty() || keys.len() > super::repository::MAX_TRACKS {
            return Err(invalid());
        }
        for key in keys {
            validate_track_key(key)?;
        }
        let mut conn = self.0.conn()?;
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let asset_paths = self.paths();
        let mut removed_paths = Vec::new();
        for key in keys {
            let file_name: Option<String> = tx
                .query_row(
                    "SELECT file_name FROM music_downloads WHERE track_key=?1",
                    [key],
                    |row| row.get(0),
                )
                .optional()?;
            tx.execute("DELETE FROM music_downloads WHERE track_key=?1", [key])?;
            if let Some(file_name) = file_name {
                removed_paths.push(asset_paths.download_path(&file_name)?);
            }
        }
        tx.commit()?;
        Ok(removed_paths)
    }

    pub(crate) fn touch_cache(&self, key: &str) -> AppResult<bool> {
        validate_track_key(key)?;
        let conn = self.0.conn()?;
        let updated = conn.execute(
            "UPDATE music_cache SET last_used_at=?1 WHERE track_key=?2",
            params![now_ms(), key],
        )?;
        Ok(updated > 0)
    }

    pub(crate) fn remove_cache_entry(&self, key: &str) -> AppResult<Option<PathBuf>> {
        validate_track_key(key)?;
        let mut conn = self.0.conn()?;
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let file_name: Option<String> = tx
            .query_row(
                "SELECT file_name FROM music_cache WHERE track_key=?1",
                [key],
                |row| row.get(0),
            )
            .optional()?;
        tx.execute("DELETE FROM music_cache WHERE track_key=?1", [key])?;
        tx.commit()?;
        let Some(file_name) = file_name else {
            return Ok(None);
        };
        Ok(Some(self.paths().cache_path(&file_name)?))
    }

    /// Upserts a completed cache entry and evicts entries beyond `MAX_CACHE_ENTRIES` (LRU).
    /// Returns file paths that should be removed from disk outside the SQLite transaction.
    pub(crate) fn record_cache_and_evict(
        &self,
        track: &MusicTrack,
        file_name: &str,
        size_bytes: u64,
    ) -> AppResult<Vec<PathBuf>> {
        validate_track(track)?;
        validate_file_name(file_name)?;
        let key = track.key();
        let now = now_ms();
        let track_json = serde_json::to_string(track)?;
        let paths = self.paths();
        let mut conn = self.0.conn()?;
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let is_downloaded: bool = tx.query_row(
            "SELECT EXISTS(SELECT 1 FROM music_downloads WHERE track_key=?1)",
            [&key],
            |row| row.get(0),
        )?;
        if is_downloaded {
            tx.commit()?;
            return Ok(vec![paths.cache_path(file_name)?]);
        }
        tx.execute(
            "INSERT INTO music_cache(track_key, track_json, file_name, size_bytes, cached_at, last_used_at)
             VALUES(?1, ?2, ?3, ?4, ?5, ?6)
             ON CONFLICT(track_key) DO UPDATE SET
                track_json = excluded.track_json,
                file_name = excluded.file_name,
                size_bytes = excluded.size_bytes,
                last_used_at = excluded.last_used_at",
            params![key, track_json, file_name, size_bytes as i64, now, now],
        )?;
        let mut stmt = tx.prepare(
            "SELECT track_key, file_name
             FROM music_cache
             ORDER BY last_used_at DESC, cached_at DESC, track_key ASC
             LIMIT -1 OFFSET ?1",
        )?;
        let evicted: Vec<(String, String)> = stmt
            .query_map([MAX_CACHE_ENTRIES as i64], |row| {
                Ok((row.get(0)?, row.get(1)?))
            })?
            .collect::<Result<_, _>>()?;
        drop(stmt);
        let mut evicted_paths = Vec::with_capacity(evicted.len());
        for (evicted_key, evicted_file) in evicted {
            tx.execute("DELETE FROM music_cache WHERE track_key=?1", [&evicted_key])?;
            evicted_paths.push(paths.cache_path(&evicted_file)?);
        }
        tx.commit()?;
        Ok(evicted_paths)
    }

    pub(crate) fn search_downloads(&self, keyword: &str) -> AppResult<Vec<MusicTrack>> {
        let query = keyword.trim().to_lowercase();
        if query.is_empty() || keyword.len() > 300 {
            return Err(invalid());
        }
        let conn = self.0.conn()?;
        let paths = self.paths();
        let mut stmt = conn.prepare(
            "SELECT track_json, display_name, file_name, size_bytes, downloaded_at
             FROM music_downloads
             ORDER BY downloaded_at DESC, track_key ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, i64>(3)?,
                row.get::<_, i64>(4)?,
            ))
        })?;
        let mut matches: Vec<(u8, i64, MusicTrack)> = Vec::new();
        for row in rows {
            let (track_json, display_name, file_name, size_bytes, downloaded_at) = row?;
            let path = paths.download_path(&file_name)?;
            if verify_existing_file(&path, size_bytes.max(0) as u64)?.is_none() {
                continue;
            }
            let track: MusicTrack = serde_json::from_str(&track_json)?;
            let name_lc = display_name.to_lowercase();
            let title_lc = track.title.to_lowercase();
            let creator_lc = track.creator.to_lowercase();
            let rank = if name_lc == query {
                Some(0)
            } else if name_lc.starts_with(&query) {
                Some(1)
            } else if name_lc.contains(&query) {
                Some(2)
            } else if title_lc.contains(&query) {
                Some(3)
            } else if creator_lc.contains(&query) {
                Some(4)
            } else {
                None
            };
            if let Some(rank) = rank {
                matches.push((rank, downloaded_at, track));
            }
        }
        matches.sort_by(|a, b| match a.0.cmp(&b.0) {
            Ordering::Equal => b.1.cmp(&a.1),
            other => other,
        });
        Ok(matches.into_iter().map(|(_, _, track)| track).collect())
    }
}
