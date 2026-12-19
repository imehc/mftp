use crate::error::{AppError, AppResult};
use crate::models::{
    AppDataClearResult, AppDataModule, AppDataUsage, AppDataUsageProgress, AppDataUsageStage,
};
use rusqlite::{Connection, OpenFlags};
use std::path::Path;
use std::time::{Duration, Instant};
use walkdir::WalkDir;

use super::Storage;

const PROGRESS_INTERVAL: Duration = Duration::from_millis(120);

#[derive(Default)]
struct RootUsage {
    main_database_bytes: u64,
    poetry_database_bytes: u64,
    translation_model_bytes: u64,
    keys_bytes: u64,
    music_downloads_bytes: u64,
    music_cache_bytes: u64,
    total_root_bytes: u64,
    scanned_files: u32,
}

fn is_db_family_file(name: &std::ffi::OsStr, base: &str) -> bool {
    let Some(name) = name.to_str() else {
        return false;
    };
    name == base
        || name
            .strip_prefix(base)
            .is_some_and(|suffix| suffix == "-wal" || suffix == "-shm")
}

fn classify_relative_path(relative: &Path, main_db_name: &str) -> AppDataUsageStage {
    let mut components = relative.components();
    let Some(first) = components.next() else {
        return AppDataUsageStage::Cache;
    };
    let second = components.next();
    let first_os = first.as_os_str();

    if second.is_none()
        && (is_db_family_file(first_os, main_db_name)
            || is_db_family_file(first_os, "poetry.sqlite3"))
    {
        return AppDataUsageStage::Database;
    }

    if first_os == "translation-models"
        || (first_os == "no_backup"
            && second.is_some_and(|part| part.as_os_str() == "translation-models"))
    {
        return AppDataUsageStage::TranslationModels;
    }

    if first_os == "keys" {
        return AppDataUsageStage::Keys;
    }

    if first_os == "music" {
        if let Some(sub) = second.map(|part| part.as_os_str()) {
            if sub == "downloads" || sub == "custom-covers" || sub == "cache" {
                return AppDataUsageStage::Music;
            }
        }
    }

    AppDataUsageStage::Cache
}

/// Walk the app data root once and accumulate every category in a single pass.
/// Previously each subdirectory was walked separately and then the root was
/// walked again for `total_bytes`, doubling filesystem metadata calls.
fn scan_root_usage(
    root: &Path,
    main_db_name: &str,
    on_progress: &mut dyn FnMut(AppDataUsageProgress),
) -> AppResult<RootUsage> {
    if !root.try_exists()? {
        return Ok(RootUsage::default());
    }
    let mut totals = RootUsage::default();
    let mut last_emit: Option<Instant> = None;

    for entry in WalkDir::new(root) {
        let entry = entry?;
        if !entry.file_type().is_file() {
            continue;
        }
        let len = entry.metadata()?.len();
        totals.total_root_bytes = totals.total_root_bytes.saturating_add(len);
        totals.scanned_files = totals.scanned_files.saturating_add(1);

        let relative = entry.path().strip_prefix(root).unwrap_or(Path::new(""));
        let stage = classify_relative_path(relative, main_db_name);
        match stage {
            AppDataUsageStage::Database => {
                if relative
                    .file_name()
                    .is_some_and(|name| is_db_family_file(name, main_db_name))
                {
                    totals.main_database_bytes = totals.main_database_bytes.saturating_add(len);
                } else {
                    totals.poetry_database_bytes = totals.poetry_database_bytes.saturating_add(len);
                }
            }
            AppDataUsageStage::TranslationModels => {
                totals.translation_model_bytes = totals.translation_model_bytes.saturating_add(len);
            }
            AppDataUsageStage::Keys => {
                totals.keys_bytes = totals.keys_bytes.saturating_add(len);
            }
            AppDataUsageStage::Music => {
                let mut components = relative.components();
                let _ = components.next();
                if components
                    .next()
                    .is_some_and(|part| part.as_os_str() == "cache")
                {
                    totals.music_cache_bytes = totals.music_cache_bytes.saturating_add(len);
                } else {
                    totals.music_downloads_bytes = totals.music_downloads_bytes.saturating_add(len);
                }
            }
            AppDataUsageStage::Cache | AppDataUsageStage::Logs => {}
        }

        let should_emit = last_emit.is_none_or(|instant| instant.elapsed() >= PROGRESS_INTERVAL);
        if should_emit {
            on_progress(AppDataUsageProgress {
                stage,
                scanned_files: totals.scanned_files,
            });
            last_emit = Some(Instant::now());
        }
    }

    Ok(totals)
}

fn query_bytes(conn: &Connection, query: &str) -> AppResult<u64> {
    let bytes = conn.query_row(query, [], |row| row.get::<_, Option<i64>>(0))?;
    Ok(bytes.unwrap_or(0).max(0) as u64)
}

impl Storage {
    pub fn app_data_usage(&self) -> AppResult<AppDataUsage> {
        self.app_data_usage_with_progress(|_| {})
    }

    pub fn app_data_usage_with_progress(
        &self,
        mut on_progress: impl FnMut(AppDataUsageProgress),
    ) -> AppResult<AppDataUsage> {
        let main_db_name = self
            .db_path
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or("mftp.sqlite3");
        let root_usage = scan_root_usage(&self.root, main_db_name, &mut on_progress)?;

        on_progress(AppDataUsageProgress {
            stage: AppDataUsageStage::Logs,
            scanned_files: root_usage.scanned_files,
        });
        let activity_logs_bytes = self.logs.usage()?;

        // “Total usage” refers to the actual usage of the application data directory. It includes elements like models and caches, which cannot be cleaned up individually.
        // Only adding up cleanable databases will significantly underreport the disk usage seen by the user.
        let total_bytes = root_usage
            .total_root_bytes
            .saturating_add(activity_logs_bytes);
        // Unclassified leftovers are reported as cache so the rows always add up
        // to the measured directory size instead of leaving a silent gap.
        let classified = root_usage
            .main_database_bytes
            .saturating_add(root_usage.poetry_database_bytes)
            .saturating_add(root_usage.translation_model_bytes)
            .saturating_add(root_usage.keys_bytes)
            .saturating_add(root_usage.music_downloads_bytes)
            .saturating_add(root_usage.music_cache_bytes)
            .saturating_add(activity_logs_bytes);
        let cache_bytes = total_bytes.saturating_sub(classified);

        on_progress(AppDataUsageProgress {
            stage: AppDataUsageStage::Database,
            scanned_files: root_usage.scanned_files,
        });
        // Usage reads must never create a missing database or apply migrations.
        let conn = Connection::open_with_flags(&self.db_path, OpenFlags::SQLITE_OPEN_READ_ONLY)?;
        let (vault_bytes, hosts_bytes, todo_bytes) = (
            query_bytes(
                &conn,
                "SELECT COALESCE(SUM(
                            LENGTH(CAST(COALESCE(id, '') AS BLOB)) +
                            LENGTH(CAST(COALESCE(title, '') AS BLOB)) +
                            LENGTH(CAST(COALESCE(url, '') AS BLOB)) +
                            LENGTH(CAST(COALESCE(username, '') AS BLOB)) +
                            LENGTH(CAST(COALESCE(password, '') AS BLOB)) +
                            LENGTH(CAST(COALESCE(category, '') AS BLOB)) +
                            LENGTH(CAST(COALESCE(notes, '') AS BLOB))
                        ), 0) FROM vault_entries",
            )?,
            query_bytes(
                &conn,
                "SELECT (
                            SELECT COALESCE(SUM(
                                LENGTH(CAST(COALESCE(id, '') AS BLOB)) +
                                LENGTH(CAST(COALESCE(label, '') AS BLOB)) +
                                LENGTH(CAST(COALESCE(host, '') AS BLOB)) +
                                LENGTH(CAST(COALESCE(username, '') AS BLOB)) +
                                LENGTH(CAST(COALESCE(auth_type, '') AS BLOB)) +
                                LENGTH(CAST(COALESCE(password, '') AS BLOB)) +
                                LENGTH(CAST(COALESCE(key_id, '') AS BLOB)) +
                                LENGTH(CAST(COALESCE(default_path, '') AS BLOB))
                            ), 0) FROM hosts
                        ) + (
                            SELECT COALESCE(SUM(
                                LENGTH(CAST(COALESCE(id, '') AS BLOB)) +
                                LENGTH(CAST(COALESCE(label, '') AS BLOB)) +
                                LENGTH(CAST(COALESCE(filename, '') AS BLOB)) +
                                LENGTH(CAST(COALESCE(private_key, '') AS BLOB))
                            ), 0) FROM ssh_keys
                        ) + (
                            SELECT COALESCE(SUM(
                                LENGTH(CAST(COALESCE(host, '') AS BLOB)) +
                                LENGTH(CAST(COALESCE(key_type, '') AS BLOB)) +
                                LENGTH(CAST(COALESCE(fingerprint, '') AS BLOB)) +
                                LENGTH(CAST(COALESCE(public_key, '') AS BLOB))
                            ), 0) FROM ssh_known_hosts
                        )",
            )?,
            query_bytes(
                &conn,
                "SELECT (SELECT COALESCE(SUM(
                            LENGTH(CAST(COALESCE(id, '') AS BLOB)) +
                            LENGTH(CAST(COALESCE(title, '') AS BLOB)) +
                            LENGTH(CAST(COALESCE(category, '') AS BLOB)) +
                            LENGTH(CAST(COALESCE(notes, '') AS BLOB)) +
                            LENGTH(CAST(COALESCE(due_date, '') AS BLOB))
                        ), 0) FROM todo_items) +
                        (SELECT COALESCE(SUM(LENGTH(CAST(document AS BLOB))),0) FROM todo_notes) +
                        (SELECT COALESCE(SUM(LENGTH(data)+LENGTH(thumbnail)),0) FROM todo_note_images)",
            )?,
        );
        Ok(AppDataUsage {
            music_bytes: query_bytes(
                &conn,
                "SELECT (SELECT COALESCE(SUM(LENGTH(CAST(value AS BLOB))),0) FROM music_data)
                      + (SELECT COALESCE(SUM(LENGTH(CAST(track_json AS BLOB)) + LENGTH(CAST(display_name AS BLOB)) + LENGTH(CAST(COALESCE(custom_creator, '') AS BLOB))),0) FROM music_downloads)
                      + (SELECT COALESCE(SUM(LENGTH(CAST(COALESCE(synced_lyrics, '') AS BLOB)) + LENGTH(CAST(COALESCE(plain_lyrics, '') AS BLOB))),0) FROM music_lyrics)",
            )?,
            music_downloads_bytes: root_usage.music_downloads_bytes,
            music_cache_bytes: root_usage.music_cache_bytes,
            vault_bytes,
            hosts_bytes,
            todo_bytes,
            main_database_bytes: root_usage.main_database_bytes,
            poetry_database_bytes: root_usage.poetry_database_bytes,
            activity_logs_bytes,
            translation_model_bytes: root_usage.translation_model_bytes,
            keys_bytes: root_usage.keys_bytes,
            cache_bytes,
            agent_session_cache_bytes: 0,
            total_bytes,
        })
    }

    pub(crate) fn freed_bytes(
        &self,
        before: AppResult<AppDataUsage>,
    ) -> (Option<u64>, Option<AppError>) {
        // Measurement must not turn a completed deletion into a failed command.
        // Unknown usage stays unknown; returning zero would claim a measurement.
        match before.and_then(|before| {
            self.app_data_usage()
                .map(|after| before.total_bytes.saturating_sub(after.total_bytes))
        }) {
            Ok(bytes) => (Some(bytes), None),
            Err(error) => (None, Some(error)),
        }
    }

    pub fn data_clear_result(
        &self,
        module: AppDataModule,
        records_deleted: u32,
        before: AppResult<AppDataUsage>,
        preserved: Vec<String>,
    ) -> AppDataClearResult {
        let (bytes_freed, usage_error) = self.freed_bytes(before);
        AppDataClearResult {
            module,
            records_deleted,
            bytes_freed,
            usage_error,
            preserved,
        }
    }
}

#[cfg(test)]
#[path = "usage_tests.rs"]
mod tests;
