use super::super::{
    invalid,
    model::{MusicDownload, MusicDownloadsSnapshot, MusicTrack},
    repository::validate_track,
};
use super::{
    default_display_name, read_custom_cover_data_url, validate_display_name, validate_file_name,
    validate_track_key, verify_existing_file, MusicAssetPaths, MAX_CACHE_ENTRIES,
};
use crate::{
    error::AppResult,
    storage::{now_ms, Storage},
};
use rusqlite::{params, OptionalExtension, TransactionBehavior};
use std::path::PathBuf;

#[derive(Clone, Debug)]
pub(crate) struct PlaybackMetadataOverride {
    pub display_name: String,
    pub custom_creator: Option<String>,
    #[cfg(desktop)]
    pub custom_artwork_file: Option<String>,
}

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

struct DownloadDetailRow {
    track_json: String,
    display_name: String,
    custom_creator: Option<String>,
    custom_artwork_file: Option<String>,
    custom_renamed: i64,
    file_name: String,
    size_bytes: i64,
    downloaded_at: i64,
    updated_at: i64,
}

struct ExistingDownloadRow {
    display_name: String,
    custom_creator: Option<String>,
    custom_artwork_file: Option<String>,
    custom_renamed: i64,
    downloaded_at: i64,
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
            "SELECT track_json, display_name, custom_creator, custom_artwork_file, custom_renamed, file_name, size_bytes, downloaded_at, updated_at
             FROM music_downloads
             ORDER BY downloaded_at DESC, track_key ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, Option<String>>(2)?,
                row.get::<_, Option<String>>(3)?,
                row.get::<_, i64>(4)?,
                row.get::<_, String>(5)?,
                row.get::<_, i64>(6)?,
                row.get::<_, i64>(7)?,
                row.get::<_, i64>(8)?,
            ))
        })?;
        let mut downloads = Vec::new();
        let mut downloads_bytes = 0u64;
        for row in rows {
            let (
                track_json,
                display_name,
                custom_creator,
                custom_artwork_file,
                custom_renamed,
                file_name,
                size_bytes,
                downloaded_at,
                updated_at,
            ) = row?;
            let path = paths.download_path(&file_name)?;
            let expected = size_bytes.max(0) as u64;
            let Some(actual) = verify_existing_file(&path, expected)? else {
                continue;
            };
            let track: MusicTrack = serde_json::from_str(&track_json)?;
            let has_custom_artwork = custom_artwork_file
                .as_deref()
                .and_then(|f| paths.custom_cover_path(f).ok())
                .and_then(|p| verify_existing_file(&p, 0).ok().flatten())
                .is_some();
            downloads_bytes = downloads_bytes.saturating_add(actual);
            downloads.push(MusicDownload {
                is_custom_renamed: custom_renamed != 0
                    || custom_creator.is_some()
                    || display_name != default_display_name(&track.title),
                track,
                display_name,
                custom_creator,
                has_custom_artwork,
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
        let paths = self.paths();
        let row: Option<DownloadDetailRow> = conn
            .query_row(
                "SELECT track_json, display_name, custom_creator, custom_artwork_file, custom_renamed, file_name, size_bytes, downloaded_at, updated_at
                 FROM music_downloads WHERE track_key=?1",
                [key],
                |row| {
                    Ok(DownloadDetailRow {
                        track_json: row.get(0)?,
                        display_name: row.get(1)?,
                        custom_creator: row.get(2)?,
                        custom_artwork_file: row.get(3)?,
                        custom_renamed: row.get(4)?,
                        file_name: row.get(5)?,
                        size_bytes: row.get(6)?,
                        downloaded_at: row.get(7)?,
                        updated_at: row.get(8)?,
                    })
                },
            )
            .optional()?;
        let Some(DownloadDetailRow {
            track_json,
            display_name,
            custom_creator,
            custom_artwork_file,
            custom_renamed,
            file_name,
            size_bytes,
            downloaded_at,
            updated_at,
        }) = row
        else {
            return Ok(None);
        };
        let path = paths.download_path(&file_name)?;
        let Some(actual) = verify_existing_file(&path, size_bytes.max(0) as u64)? else {
            return Ok(None);
        };
        let track: MusicTrack = serde_json::from_str(&track_json)?;
        let has_custom_artwork = custom_artwork_file
            .as_deref()
            .and_then(|f| paths.custom_cover_path(f).ok())
            .and_then(|p| verify_existing_file(&p, 0).ok().flatten())
            .is_some();
        Ok(Some(MusicDownload {
            is_custom_renamed: custom_renamed != 0
                || custom_creator.is_some()
                || display_name != default_display_name(&track.title),
            track,
            display_name,
            custom_creator,
            has_custom_artwork,
            size_bytes: actual,
            downloaded_at: downloaded_at as f64,
            updated_at: updated_at as f64,
        }))
    }

    #[cfg(test)]
    pub(crate) fn display_name_for(&self, key: &str) -> AppResult<Option<String>> {
        Ok(self.playback_metadata_for(key)?.map(|m| m.display_name))
    }

    pub(crate) fn playback_metadata_for(
        &self,
        key: &str,
    ) -> AppResult<Option<PlaybackMetadataOverride>> {
        if validate_track_key(key).is_err() {
            return Ok(None);
        }
        let conn = self.0.conn()?;
        #[cfg(desktop)]
        {
            let row: Option<(String, Option<String>, Option<String>)> = conn
                .query_row(
                    "SELECT display_name, custom_creator, custom_artwork_file FROM music_downloads WHERE track_key=?1",
                    [key],
                    |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
                )
                .optional()?;
            Ok(
                row.map(|(display_name, custom_creator, custom_artwork_file)| {
                    PlaybackMetadataOverride {
                        display_name,
                        custom_creator,
                        custom_artwork_file,
                    }
                }),
            )
        }
        #[cfg(not(desktop))]
        {
            let row: Option<(String, Option<String>)> = conn
                .query_row(
                    "SELECT display_name, custom_creator FROM music_downloads WHERE track_key=?1",
                    [key],
                    |row| Ok((row.get(0)?, row.get(1)?)),
                )
                .optional()?;
            Ok(
                row.map(|(display_name, custom_creator)| PlaybackMetadataOverride {
                    display_name,
                    custom_creator,
                }),
            )
        }
    }

    pub(crate) fn custom_artwork_data_url(&self, key: &str) -> AppResult<Option<String>> {
        validate_track_key(key)?;
        let conn = self.0.conn()?;
        let file: Option<Option<String>> = conn
            .query_row(
                "SELECT custom_artwork_file FROM music_downloads WHERE track_key=?1",
                [key],
                |row| row.get(0),
            )
            .optional()?;
        let Some(Some(file_name)) = file else {
            return Ok(None);
        };
        let path = self.paths().custom_cover_path(&file_name)?;
        read_custom_cover_data_url(&path)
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
        let existing: Option<ExistingDownloadRow> = tx
            .query_row(
                "SELECT display_name, custom_creator, custom_artwork_file, custom_renamed, downloaded_at FROM music_downloads WHERE track_key=?1",
                [&key],
                |row| {
                    Ok(ExistingDownloadRow {
                        display_name: row.get(0)?,
                        custom_creator: row.get(1)?,
                        custom_artwork_file: row.get(2)?,
                        custom_renamed: row.get(3)?,
                        downloaded_at: row.get(4)?,
                    })
                },
            )
            .optional()?;
        let final_name = match display_name {
            Some(name) => validate_display_name(&name)?,
            None => existing
                .as_ref()
                .map(|row| row.display_name.clone())
                .unwrap_or_else(|| default_display_name(&track.title)),
        };
        let (custom_creator, custom_artwork_file, custom_renamed, downloaded_at) =
            existing.map_or((None, None, 0, now), |row| {
                (
                    row.custom_creator,
                    row.custom_artwork_file,
                    row.custom_renamed,
                    row.downloaded_at,
                )
            });
        tx.execute(
            "INSERT INTO music_downloads(track_key, track_json, display_name, custom_creator, custom_artwork_file, custom_renamed, file_name, size_bytes, downloaded_at, updated_at)
             VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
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
                custom_creator,
                custom_artwork_file,
                custom_renamed,
                file_name,
                size_bytes as i64,
                downloaded_at,
                now
            ],
        )?;
        // Once permanently downloaded, remove duplicate cache index entry.
        tx.execute("DELETE FROM music_cache WHERE track_key=?1", [&key])?;
        tx.commit()?;
        let has_custom_artwork = custom_artwork_file.is_some();
        Ok(MusicDownload {
            is_custom_renamed: custom_renamed != 0 || custom_creator.is_some(),
            track: track.clone(),
            display_name: final_name,
            custom_creator,
            has_custom_artwork,
            size_bytes,
            downloaded_at: downloaded_at as f64,
            updated_at: now as f64,
        })
    }

    pub(crate) fn delete_downloads(&self, keys: &[String]) -> AppResult<Vec<PathBuf>> {
        if keys.is_empty() || keys.len() > super::super::repository::MAX_TRACKS {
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
            let row: Option<(String, Option<String>)> = tx
                .query_row(
                    "SELECT file_name, custom_artwork_file FROM music_downloads WHERE track_key=?1",
                    [key],
                    |row| Ok((row.get(0)?, row.get(1)?)),
                )
                .optional()?;
            tx.execute("DELETE FROM music_downloads WHERE track_key=?1", [key])?;
            if let Some((file_name, custom_artwork_file)) = row {
                removed_paths.push(asset_paths.download_path(&file_name)?);
                if let Some(cover) = custom_artwork_file {
                    if let Ok(cover_path) = asset_paths.custom_cover_path(&cover) {
                        removed_paths.push(cover_path);
                    }
                }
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
}
