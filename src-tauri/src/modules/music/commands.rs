use super::{bilibili::Bilibili, model::*, repository::MusicRepository, service::LIBRARY_EVENT};
use crate::{
    adapters::activity_log::StorageActivityLog, app::services::AppServices, error::AppResult,
};
use std::sync::Arc;
use tauri::{Emitter, State};

fn source(state: &AppServices) -> AppResult<Bilibili> {
    Bilibili::new(
        state.diagnostics.clone(),
        Arc::new(StorageActivityLog(state.storage.clone())),
    )
}

#[tauri::command]
#[specta::specta]
pub async fn music_search(
    state: State<'_, AppServices>,
    keyword: String,
    page: u32,
) -> AppResult<MusicPage> {
    let diagnostics = state.diagnostics.clone();
    let storage = state.storage.clone();
    state
        .executor
        .blocking_unlogged(move || {
            Bilibili::new(diagnostics, Arc::new(StorageActivityLog(storage)))?
                .search(&keyword, page)
        })
        .await
}

#[tauri::command]
#[specta::specta]
pub async fn music_recommendations(
    state: State<'_, AppServices>,
    video_id: Option<String>,
) -> AppResult<MusicPage> {
    let state_copy = state.inner().clone();
    state
        .executor
        .blocking_unlogged(move || {
            let source = source(&state_copy)?;
            match video_id {
                Some(id) => source.related(&id),
                None => source.popular(),
            }
        })
        .await
}

#[tauri::command]
#[specta::specta]
pub async fn music_parts(
    state: State<'_, AppServices>,
    video_id: String,
) -> AppResult<Vec<MusicTrack>> {
    let state_copy = state.inner().clone();
    state
        .executor
        .blocking_unlogged(move || source(&state_copy)?.parts(&video_id))
        .await
}

#[tauri::command]
#[specta::specta]
pub async fn music_library(state: State<'_, AppServices>) -> AppResult<MusicLibrary> {
    let repository = MusicRepository(state.storage.clone());
    state
        .executor
        .blocking_unlogged(move || repository.library())
        .await
}

#[tauri::command]
#[specta::specta]
pub async fn music_library_update(
    app: tauri::AppHandle,
    state: State<'_, AppServices>,
    action: MusicLibraryAction,
) -> AppResult<MusicLibrary> {
    let repository = MusicRepository(state.storage.clone());
    let library = state
        .executor
        .blocking_unlogged(move || repository.mutate(action))
        .await?;
    let _ = app.emit(LIBRARY_EVENT, ());
    Ok(library)
}

#[tauri::command]
#[specta::specta]
pub fn music_snapshot(state: State<'_, AppServices>) -> MusicSnapshot {
    state.music.snapshot()
}

#[tauri::command]
#[specta::specta]
pub async fn music_control(
    state: State<'_, AppServices>,
    action: MusicAction,
) -> AppResult<MusicSnapshot> {
    state.music.action(action).await
}

#[tauri::command]
#[specta::specta]
pub async fn music_enqueue(
    state: State<'_, AppServices>,
    tracks: Vec<MusicTrack>,
    mode: MusicEnqueueMode,
) -> AppResult<MusicSnapshot> {
    state.music.enqueue(tracks, mode).await
}
