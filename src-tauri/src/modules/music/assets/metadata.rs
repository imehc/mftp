use super::super::{
    invalid,
    model::{MusicDownload, MusicDownloadMetadataInput, MusicTrack},
};
use super::{
    default_display_name, repo::MusicAssetRepository, store_custom_cover, validate_display_name,
    validate_track_key, verify_existing_file,
};
use crate::{
    error::{AppError, AppResult},
    storage::now_ms,
};
use rusqlite::{params, OptionalExtension, TransactionBehavior};
use std::{cmp::Ordering, fs};

struct StoredDownloadMetaRow {
    track_json: String,
    old_name: String,
    old_creator: Option<String>,
    old_artwork: Option<String>,
    old_renamed: i64,
    file_name: String,
    size_bytes: i64,
    downloaded_at: i64,
}

impl MusicAssetRepository {
    pub(crate) fn rename_download(&self, key: &str, name: &str) -> AppResult<MusicDownload> {
        self.update_download_metadata(MusicDownloadMetadataInput {
            key: key.to_owned(),
            display_name: Some(name.to_owned()),
            creator: None,
            artwork_base64: None,
            artwork_url: None,
            clear_artwork: false,
        })
    }

    pub(crate) fn update_download_metadata(
        &self,
        input: MusicDownloadMetadataInput,
    ) -> AppResult<MusicDownload> {
        validate_track_key(&input.key)?;
        let next_name = match &input.display_name {
            Some(name) => Some(validate_display_name(name)?),
            None => None,
        };
        let next_creator = match &input.creator {
            Some(raw) if raw.trim().is_empty() => Some(None),
            Some(raw) => Some(Some(validate_display_name(raw)?)),
            None => None,
        };
        let paths = self.paths();
        let now = now_ms();
        let new_artwork_file = match &input.artwork_base64 {
            Some(b64) if !b64.trim().is_empty() => {
                Some(store_custom_cover(&paths, &input.key, b64)?)
            }
            _ => None,
        };
        let mut conn = self.0.conn()?;
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let row: Option<StoredDownloadMetaRow> = tx
            .query_row(
                "SELECT track_json, display_name, custom_creator, custom_artwork_file, custom_renamed, file_name, size_bytes, downloaded_at
                 FROM music_downloads WHERE track_key=?1",
                [&input.key],
                |row| {
                    Ok(StoredDownloadMetaRow {
                        track_json: row.get(0)?,
                        old_name: row.get(1)?,
                        old_creator: row.get(2)?,
                        old_artwork: row.get(3)?,
                        old_renamed: row.get(4)?,
                        file_name: row.get(5)?,
                        size_bytes: row.get(6)?,
                        downloaded_at: row.get(7)?,
                    })
                },
            )
            .optional()?;
        let Some(StoredDownloadMetaRow {
            track_json,
            old_name,
            old_creator,
            old_artwork,
            old_renamed,
            file_name,
            size_bytes,
            downloaded_at,
        }) = row
        else {
            if let Some(created) = &new_artwork_file {
                if let Ok(path) = paths.custom_cover_path(created) {
                    let _ = fs::remove_file(path);
                }
            }
            return Err(AppError::external(
                "music:not_found",
                "Downloaded song not found",
            ));
        };
        let path = paths.download_path(&file_name)?;
        let actual = verify_existing_file(&path, size_bytes.max(0) as u64)?.ok_or_else(|| {
            AppError::external("music:not_found", "Downloaded song file is missing")
        })?;
        let display_name = next_name.unwrap_or(old_name);
        let custom_creator = next_creator.unwrap_or(old_creator);
        let (custom_artwork_file, remove_old_artwork) = if let Some(new_file) = new_artwork_file {
            let remove = old_artwork.filter(|old| old != &new_file);
            (Some(new_file), remove)
        } else if input.clear_artwork {
            (None, old_artwork)
        } else {
            (old_artwork, None)
        };
        let track: MusicTrack = serde_json::from_str(&track_json)?;
        let renamed_flag = if input.display_name.is_some() || input.creator.is_some() {
            i64::from(
                display_name != default_display_name(&track.title) || custom_creator.is_some(),
            )
        } else {
            old_renamed
        };
        tx.execute(
            "UPDATE music_downloads
             SET display_name=?1, custom_creator=?2, custom_artwork_file=?3, custom_renamed=?4, updated_at=?5
             WHERE track_key=?6",
            params![
                display_name,
                custom_creator,
                custom_artwork_file,
                renamed_flag,
                now,
                input.key
            ],
        )?;
        tx.commit()?;
        if let Some(old_file) = remove_old_artwork {
            if let Ok(old_path) = paths.custom_cover_path(&old_file) {
                let _ = fs::remove_file(old_path);
            }
        }
        Ok(MusicDownload {
            is_custom_renamed: renamed_flag != 0,
            track,
            display_name,
            custom_creator,
            has_custom_artwork: custom_artwork_file.is_some(),
            size_bytes: actual,
            downloaded_at: downloaded_at as f64,
            updated_at: now as f64,
        })
    }

    pub(crate) fn search_downloads(&self, keyword: &str) -> AppResult<Vec<MusicTrack>> {
        let query = keyword.trim().to_lowercase();
        if query.is_empty() || keyword.len() > 300 {
            return Err(invalid());
        }
        let conn = self.0.conn()?;
        let paths = self.paths();
        let mut stmt = conn.prepare(
            "SELECT track_json, display_name, custom_creator, file_name, size_bytes, downloaded_at
             FROM music_downloads
             ORDER BY downloaded_at DESC, track_key ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, Option<String>>(2)?,
                row.get::<_, String>(3)?,
                row.get::<_, i64>(4)?,
                row.get::<_, i64>(5)?,
            ))
        })?;
        let mut matches: Vec<(u8, i64, MusicTrack)> = Vec::new();
        for row in rows {
            let (track_json, display_name, custom_creator, file_name, size_bytes, downloaded_at) =
                row?;
            // Filter cheaply in memory before parsing JSON or hitting the filesystem with `stat`.
            let name_lc = display_name.to_lowercase();
            let custom_creator_lc = custom_creator.as_deref().map(str::to_lowercase);
            let quick_match = name_lc.contains(&query)
                || custom_creator_lc
                    .as_deref()
                    .is_some_and(|creator| creator.contains(&query))
                || track_json.to_lowercase().contains(&query);
            if !quick_match {
                continue;
            }
            let track: MusicTrack = serde_json::from_str(&track_json)?;
            let title_lc = track.title.to_lowercase();
            let creator_lc = custom_creator_lc.unwrap_or_else(|| track.creator.to_lowercase());
            let raw_creator_lc = track.creator.to_lowercase();
            let rank = if name_lc == query {
                Some(0)
            } else if name_lc.starts_with(&query) {
                Some(1)
            } else if name_lc.contains(&query) {
                Some(2)
            } else if title_lc.contains(&query) {
                Some(3)
            } else if creator_lc.contains(&query) || raw_creator_lc.contains(&query) {
                Some(4)
            } else {
                None
            };
            let Some(rank) = rank else {
                continue;
            };
            let path = paths.download_path(&file_name)?;
            if verify_existing_file(&path, size_bytes.max(0) as u64)?.is_none() {
                continue;
            }
            matches.push((rank, downloaded_at, track));
        }
        matches.sort_by(|a, b| match a.0.cmp(&b.0) {
            Ordering::Equal => b.1.cmp(&a.1),
            other => other,
        });
        Ok(matches.into_iter().map(|(_, _, track)| track).collect())
    }
}
