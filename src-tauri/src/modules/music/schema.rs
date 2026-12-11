use crate::error::{AppError, AppResult};
use rusqlite::{Connection, OptionalExtension};

const ASSET_TABLES: &str = "
CREATE TABLE IF NOT EXISTS music_downloads (
    track_key TEXT PRIMARY KEY,
    track_json TEXT NOT NULL,
    display_name TEXT NOT NULL,
    file_name TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    downloaded_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS music_cache (
    track_key TEXT PRIMARY KEY,
    track_json TEXT NOT NULL,
    file_name TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    cached_at INTEGER NOT NULL,
    last_used_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_music_cache_last_used
ON music_cache(last_used_at DESC, cached_at DESC);
";

pub(crate) fn init(conn: &mut Connection) -> AppResult<()> {
    let tx = conn.transaction()?;
    let version: Option<String> = tx
        .query_row(
            "SELECT value FROM app_meta WHERE key='music_schema_version'",
            [],
            |row| row.get(0),
        )
        .optional()?;
    match version.as_deref() {
        None => {
            tx.execute_batch(&format!(
                "CREATE TABLE IF NOT EXISTS music_data (key TEXT PRIMARY KEY, value TEXT NOT NULL);
                {ASSET_TABLES}
                INSERT INTO app_meta(key,value) VALUES('music_schema_version','2');"
            ))?;
        }
        Some("1") => {
            tx.execute_batch(&format!(
                "{ASSET_TABLES}
                UPDATE app_meta SET value='2' WHERE key='music_schema_version';"
            ))?;
        }
        Some("2") => {
            tx.execute_batch(ASSET_TABLES)?;
        }
        Some(_) => {
            return Err(AppError::external(
                "music:schema",
                "Unsupported music schema version",
            ));
        }
    }
    tx.commit()?;
    Ok(())
}
