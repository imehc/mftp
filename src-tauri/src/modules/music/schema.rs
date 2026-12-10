use crate::error::{AppError, AppResult};
use rusqlite::{Connection, OptionalExtension};

pub(crate) fn init(conn: &mut Connection) -> AppResult<()> {
    let tx = conn.transaction()?;
    let version: Option<String> = tx
        .query_row(
            "SELECT value FROM app_meta WHERE key='music_schema_version'",
            [],
            |row| row.get(0),
        )
        .optional()?;
    if version.as_deref().is_some_and(|v| v != "1") {
        return Err(AppError::external(
            "music:schema",
            "Unsupported music schema version",
        ));
    }
    if version.is_none() {
        tx.execute_batch(
            "CREATE TABLE music_data (key TEXT PRIMARY KEY, value TEXT NOT NULL);
            INSERT INTO app_meta(key,value) VALUES('music_schema_version','1');",
        )?;
    }
    tx.commit()?;
    Ok(())
}
