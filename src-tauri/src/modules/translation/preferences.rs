use super::model::{TranslationHistoryEntry, TranslationPreferences, TranslationRequest};
use crate::error::{AppError, AppResult, CustomErrorCode};
use crate::storage::{add_column_if_missing, now_ms};
use rusqlite::{params, Connection, OptionalExtension, TransactionBehavior};

pub(crate) fn init(conn: &mut Connection) -> AppResult<()> {
    let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let version: Option<String> = tx
        .query_row(
            "SELECT value FROM app_meta WHERE key='translation_schema_version'",
            [],
            |row| row.get(0),
        )
        .optional()?;
    match version.as_deref() {
        Some("3") => return Ok(()),
        Some("1" | "2") | None => {}
        Some(_) => {
            return Err(std::io::Error::new(
                std::io::ErrorKind::InvalidData,
                "Unsupported translation schema version",
            )
            .into())
        }
    }
    tx.execute_batch("CREATE TABLE IF NOT EXISTS translation_preferences (
        id INTEGER PRIMARY KEY CHECK(id=1), chinese TEXT NOT NULL DEFAULT 'en',
        english TEXT NOT NULL DEFAULT 'zh-CN', save INTEGER NOT NULL DEFAULT 1,
        generation INTEGER NOT NULL DEFAULT 0);
        INSERT OR IGNORE INTO translation_preferences(id) VALUES(1);
        CREATE TABLE IF NOT EXISTS translation_history (
        id TEXT PRIMARY KEY, created INTEGER NOT NULL, source TEXT NOT NULL, target TEXT NOT NULL,
        original TEXT NOT NULL, translated TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS translation_history_time ON translation_history(created DESC,id DESC);")?;
    add_column_if_missing(
        &tx,
        "translation_history",
        "from_selection",
        "INTEGER NOT NULL DEFAULT 0",
    )?;
    add_column_if_missing(&tx, "translation_history", "model_id", "TEXT")?;
    tx.execute(
        "INSERT INTO app_meta(key,value) VALUES('translation_schema_version','3')
        ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        [],
    )?;
    tx.commit()?;
    Ok(())
}

pub(super) fn read(conn: &Connection) -> AppResult<(TranslationPreferences, i64)> {
    Ok(conn.query_row(
        "SELECT chinese,english,save,generation FROM translation_preferences WHERE id=1",
        [],
        |r| {
            Ok((
                TranslationPreferences {
                    chinese_target: r.get(0)?,
                    english_target: r.get(1)?,
                    save_history: r.get(2)?,
                },
                r.get(3)?,
            ))
        },
    )?)
}

pub(super) fn save(conn: &Connection, value: &TranslationPreferences) -> AppResult<()> {
    for lang in [&value.chinese_target, &value.english_target] {
        if !matches!(
            lang.as_str(),
            "en" | "zh-CN" | "ja" | "ko" | "fr" | "de" | "es"
        ) {
            return Err(AppError::custom(CustomErrorCode::TranslationInputInvalid));
        }
    }
    conn.execute("UPDATE translation_preferences SET chinese=?1, english=?2, generation=generation+(save<>?3), save=?3 WHERE id=1",
        params![value.chinese_target,value.english_target,value.save_history])?;
    Ok(())
}

pub(super) fn record(
    conn: &Connection,
    generation: i64,
    request: &TranslationRequest,
    output: &str,
    from_selection: bool,
) -> AppResult<()> {
    conn.execute("INSERT OR IGNORE INTO translation_history(id,created,source,target,original,translated,from_selection,model_id)
        SELECT ?1,?2,?3,?4,?5,?6,?7,?8 FROM translation_preferences WHERE id=1 AND save=1 AND generation=?9",
        params![request.request_id,now_ms(),request.source_language,request.target_language,request.text,output,from_selection,request.model_id,generation])?;
    Ok(())
}

pub(super) fn page(
    conn: &Connection,
    search: &str,
    offset: u32,
) -> AppResult<Vec<TranslationHistoryEntry>> {
    let mut stmt = conn.prepare(
        "SELECT id,created,source,target,original,translated,from_selection,model_id FROM translation_history
        WHERE ?1='' OR instr(lower(original),lower(?1))>0 OR instr(lower(translated),lower(?1))>0
        ORDER BY created DESC,id DESC LIMIT 31 OFFSET ?2",
    )?;
    let rows = stmt.query_map(params![search, offset], |r| {
        Ok(TranslationHistoryEntry {
            id: r.get(0)?,
            created_at: r.get::<_, i64>(1)? as f64,
            source_language: r.get(2)?,
            target_language: r.get(3)?,
            original: r.get(4)?,
            translated: r.get(5)?,
            from_selection: r.get(6)?,
            model_id: r.get(7)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

pub(super) fn clear(conn: &mut Connection) -> AppResult<()> {
    let tx = conn.transaction()?;
    tx.execute("DELETE FROM translation_history", [])?;
    tx.execute(
        "UPDATE translation_preferences SET generation=generation+1 WHERE id=1",
        [],
    )?;
    tx.commit()?;
    Ok(())
}
