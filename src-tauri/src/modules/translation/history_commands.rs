use super::{model::*, preferences};
use crate::{app::services::AppServices, error::AppResult};
use tauri::State;

#[tauri::command]
#[specta::specta]
pub async fn translation_preferences(
    state: State<'_, AppServices>,
) -> AppResult<TranslationPreferences> {
    let storage = state.storage.clone();
    state
        .executor
        .blocking_unlogged(move || Ok(preferences::read(&storage.conn()?)?.0))
        .await
}

#[tauri::command]
#[specta::specta]
pub async fn translation_preferences_save(
    state: State<'_, AppServices>,
    preferences: TranslationPreferences,
) -> AppResult<()> {
    let storage = state.storage.clone();
    state
        .executor
        .blocking_unlogged(move || preferences::save(&storage.conn()?, &preferences))
        .await
}

#[tauri::command]
#[specta::specta]
pub async fn translation_history(
    state: State<'_, AppServices>,
    search: String,
    offset: u32,
) -> AppResult<Vec<TranslationHistoryEntry>> {
    let storage = state.storage.clone();
    state
        .executor
        .blocking_unlogged(move || preferences::page(&storage.conn()?, &search, offset))
        .await
}

#[tauri::command]
#[specta::specta]
pub async fn translation_history_delete(
    state: State<'_, AppServices>,
    id: String,
) -> AppResult<()> {
    let storage = state.storage.clone();
    state
        .executor
        .blocking_unlogged(move || {
            storage
                .conn()?
                .execute("DELETE FROM translation_history WHERE id=?1", [id])?;
            Ok(())
        })
        .await
}

#[tauri::command]
#[specta::specta]
pub async fn translation_history_clear(state: State<'_, AppServices>) -> AppResult<()> {
    let storage = state.storage.clone();
    state
        .executor
        .blocking_unlogged(move || preferences::clear(&mut storage.conn()?))
        .await
}
