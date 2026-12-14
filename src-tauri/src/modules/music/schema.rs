use crate::error::{AppError, AppResult};
use rusqlite::{Connection, OptionalExtension};

const ASSET_TABLES: &str = "
CREATE TABLE IF NOT EXISTS music_downloads (
    track_key TEXT PRIMARY KEY,
    track_json TEXT NOT NULL,
    display_name TEXT NOT NULL,
    custom_creator TEXT,
    custom_artwork_file TEXT,
    custom_renamed INTEGER NOT NULL DEFAULT 0,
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
CREATE TABLE IF NOT EXISTS music_lyrics (
    track_key TEXT PRIMARY KEY,
    synced_lyrics TEXT,
    plain_lyrics TEXT,
    source TEXT NOT NULL,
    matched_title TEXT,
    matched_artist TEXT,
    offset_ms INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL
);
";

fn ensure_download_columns(tx: &rusqlite::Transaction<'_>) -> AppResult<()> {
    let mut stmt = tx.prepare("PRAGMA table_info(music_downloads)")?;
    let existing: Vec<String> = stmt
        .query_map([], |row| row.get::<_, String>(1))?
        .collect::<Result<_, _>>()?;
    drop(stmt);
    if !existing.iter().any(|c| c == "custom_creator") {
        tx.execute(
            "ALTER TABLE music_downloads ADD COLUMN custom_creator TEXT",
            [],
        )?;
    }
    if !existing.iter().any(|c| c == "custom_artwork_file") {
        tx.execute(
            "ALTER TABLE music_downloads ADD COLUMN custom_artwork_file TEXT",
            [],
        )?;
    }
    if !existing.iter().any(|c| c == "custom_renamed") {
        tx.execute(
            "ALTER TABLE music_downloads ADD COLUMN custom_renamed INTEGER NOT NULL DEFAULT 0",
            [],
        )?;
    }
    Ok(())
}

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
                INSERT INTO app_meta(key,value) VALUES('music_schema_version','3');"
            ))?;
        }
        Some("1") => {
            tx.execute_batch(ASSET_TABLES)?;
            ensure_download_columns(&tx)?;
            tx.execute(
                "UPDATE app_meta SET value='3' WHERE key='music_schema_version'",
                [],
            )?;
        }
        Some("2") => {
            tx.execute_batch(ASSET_TABLES)?;
            ensure_download_columns(&tx)?;
            tx.execute(
                "UPDATE app_meta SET value='3' WHERE key='music_schema_version'",
                [],
            )?;
        }
        Some("3") => {
            tx.execute_batch(ASSET_TABLES)?;
            ensure_download_columns(&tx)?;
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
