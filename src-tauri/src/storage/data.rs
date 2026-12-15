use crate::error::{AppError, AppResult, CustomErrorCode};
use crate::models::AppDataModule;
use std::fs;
use std::path::Path;

use super::Storage;

impl Storage {
    pub fn clear_data_module(&self, module: AppDataModule) -> AppResult<u32> {
        // File-backed modules are routed by the command layer; reaching here
        // means a caller bypassed that routing.
        if matches!(
            module,
            AppDataModule::TranslationModels | AppDataModule::Cache | AppDataModule::MusicCache
        ) {
            return Err(AppError::custom(
                CustomErrorCode::AppDataModuleSeparateStore,
            ));
        }
        if module == AppDataModule::ActivityLogs {
            return self.clear_activity_logs(None);
        }
        let mut conn = self.conn()?;
        let tx = conn.transaction()?;
        let changed = match module {
            AppDataModule::Music => {
                tx.execute("DELETE FROM music_data", [])?
                    + tx.execute("DELETE FROM music_downloads", [])?
                    + tx.execute("DELETE FROM music_cache", [])?
                    + tx.execute("DELETE FROM music_lyrics", [])?
            }
            AppDataModule::Vault => tx.execute("DELETE FROM vault_entries", [])?,
            AppDataModule::Hosts => {
                tx.execute("DELETE FROM hosts", [])?
                    + tx.execute("DELETE FROM ssh_keys", [])?
                    + tx.execute("DELETE FROM ssh_known_hosts", [])?
            }
            AppDataModule::Todo => {
                tx.execute("DELETE FROM todo_note_drafts", [])?;
                tx.execute("DELETE FROM todo_items", [])?
            }
            AppDataModule::ActivityLogs => return self.clear_activity_logs(None),
            AppDataModule::Poetry
            | AppDataModule::TranslationModels
            | AppDataModule::Cache
            | AppDataModule::MusicCache => {
                // The entry layer routes poetry clears to its own database and
                // file-backed modules to filesystem deletes; reaching here means
                // a caller bypassed that routing.
                return Err(AppError::custom(
                    CustomErrorCode::AppDataModuleSeparateStore,
                ));
            }
        };
        tx.commit()?;
        if module == AppDataModule::Music {
            self.clear_music_files()?;
        }
        Ok(changed as u32)
    }

    /// Extraction leftovers only. Databases, models and downloads are never
    /// touched so a cache clear cannot cost the user a re-download.
    pub fn clear_cache(&self) -> AppResult<u32> {
        let temp = self.root.join("poetry-tmp");
        if !temp.try_exists()? {
            return Ok(0);
        }
        fs::remove_dir_all(temp)?;
        Ok(1)
    }

    /// Removes only recently played music cache entries and files, never touching
    /// downloaded tracks, playlists, favorites or playback history.
    pub fn clear_music_cache(&self) -> AppResult<u32> {
        let mut conn = self.conn()?;
        let tx = conn.transaction()?;
        let rows = tx.execute("DELETE FROM music_cache", [])? as u32;
        tx.commit()?;
        let files = crate::modules::music::assets::MusicAssetPaths::new(self.root.clone())
            .clear_cache_dir()?;
        Ok(rows.max(files))
    }

    /// Removes all in-app music audio files (`downloads/` and `cache/`).
    pub fn clear_music_files(&self) -> AppResult<()> {
        crate::modules::music::assets::MusicAssetPaths::new(self.root.clone())
            .clear_all_music_files()
    }

    pub fn clear_poetry_database(&self) -> AppResult<()> {
        let path = self.root.join("poetry.sqlite3");
        for suffix in ["", "-wal", "-shm"] {
            let target = format!("{}{}", path.display(), suffix);
            if Path::new(&target).try_exists()? {
                fs::remove_file(target)?;
            }
        }
        let temp_dir = self.root.join("poetry-tmp");
        if temp_dir.try_exists()? {
            fs::remove_dir_all(temp_dir)?;
        }
        Ok(())
    }

    #[cfg(test)]
    pub fn reset_database(&self) -> AppResult<u32> {
        let mut conn = self.conn()?;
        let tx = conn.transaction()?;
        let changed = Self::reset_database_in(&tx)?;
        tx.commit()?;
        Ok(changed)
    }

    pub(super) fn reset_database_in(tx: &rusqlite::Transaction<'_>) -> AppResult<u32> {
        let tables = [
            "hosts",
            "ssh_keys",
            "ssh_known_hosts",
            "activity_logs",
            "vault_entries",
            "todo_items",
            "app_meta",
        ];
        let mut changed = tx.execute("DELETE FROM translation_history", [])?;
        changed += tx.execute("DELETE FROM music_data", [])?;
        changed += tx.execute("DELETE FROM music_downloads", [])?;
        changed += tx.execute("DELETE FROM music_cache", [])?;
        changed += tx.execute("DELETE FROM music_lyrics", [])?;
        tx.execute("UPDATE translation_preferences SET chinese='en',english='zh-CN',save=1,generation=generation+1 WHERE id=1", [])?;
        #[cfg(desktop)]
        {
            changed += tx.execute("DELETE FROM mcp_credentials", [])?;
            tx.execute(
                "UPDATE mcp_settings SET port=?1 WHERE id=1",
                [crate::modules::mcp::repository::DEFAULT_PORT],
            )?;
        }
        changed += crate::modules::lan_transfer::schema::reset(tx)?;
        changed += crate::modules::ai::schema::reset(tx)?;
        for table in tables {
            changed += match table {
                "hosts" => tx.execute("DELETE FROM hosts", [])?,
                "ssh_keys" => tx.execute("DELETE FROM ssh_keys", [])?,
                "ssh_known_hosts" => tx.execute("DELETE FROM ssh_known_hosts", [])?,
                "activity_logs" => tx.execute("DELETE FROM activity_logs", [])?,
                "vault_entries" => tx.execute("DELETE FROM vault_entries", [])?,
                "todo_items" => {
                    tx.execute("DELETE FROM todo_note_drafts", [])?;
                    tx.execute("DELETE FROM todo_items", [])?
                }
                // Schema versions and retired-source markers describe the
                // retained database, not user preferences. Clearing them can
                // replay ALTER TABLE or reimport deleted legacy credentials.
                "app_meta" => tx.execute(
                    "DELETE FROM app_meta WHERE key NOT IN (
                        'music_schema_version', 'legacy_json_migrated', 'ai_schema_version', 'todo_schema_version',
                        'activity_diagnostics_schema_version',
                        'activity_file_schema_version', 'mcp_schema_version', 'translation_schema_version'
                    )",
                    [],
                )?,
                _ => 0,
            };
        }
        Ok(changed as u32)
    }
}

#[cfg(test)]
#[path = "data_tests.rs"]
mod tests;
