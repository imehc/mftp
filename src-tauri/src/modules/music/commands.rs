use super::{
    assets_repo::MusicAssetRepository, bilibili::Bilibili, invalid, model::*,
    repository::MusicRepository, service::LIBRARY_EVENT,
};
use crate::{
    adapters::activity_log::StorageActivityLog, app::services::AppServices, error::AppResult,
};
use std::{collections::HashSet, sync::Arc};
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
            if keyword.trim().is_empty() || keyword.len() > 300 || !(1..=1000).contains(&page) {
                return Err(invalid());
            }
            let local = MusicAssetRepository(storage.clone()).search_downloads(&keyword)?;
            let local_keys: HashSet<String> = local.iter().map(MusicTrack::key).collect();
            let remote = Bilibili::new(diagnostics, Arc::new(StorageActivityLog(storage)))
                .and_then(|client| client.search(&keyword, page));
            if page == 1 {
                match remote {
                    Ok(remote_page) => {
                        let mut tracks = local;
                        tracks.extend(
                            remote_page
                                .tracks
                                .into_iter()
                                .filter(|track| !local_keys.contains(&track.key())),
                        );
                        Ok(MusicPage {
                            tracks,
                            page: 1,
                            has_more: remote_page.has_more,
                            remote_error: None,
                        })
                    }
                    Err(error) if !local.is_empty() => Ok(MusicPage {
                        tracks: local,
                        page: 1,
                        has_more: false,
                        remote_error: Some(error),
                    }),
                    Err(error) => Err(error),
                }
            } else {
                let mut remote_page = remote?;
                remote_page
                    .tracks
                    .retain(|track| !local_keys.contains(&track.key()));
                Ok(remote_page)
            }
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
pub async fn music_downloads(state: State<'_, AppServices>) -> AppResult<MusicDownloadsSnapshot> {
    let repo = MusicAssetRepository(state.storage.clone());
    state
        .executor
        .blocking_unlogged(move || repo.downloads_snapshot())
        .await
}

#[tauri::command]
#[specta::specta]
pub async fn music_download(
    state: State<'_, AppServices>,
    track: MusicTrack,
) -> AppResult<MusicDownloadResult> {
    let assets = state.music.assets()?;
    state
        .executor
        .blocking_unlogged(move || assets.download(track))
        .await
}

#[tauri::command]
#[specta::specta]
pub async fn music_download_cancel(state: State<'_, AppServices>, key: String) -> AppResult<()> {
    let assets = state.music.assets()?;
    state
        .executor
        .blocking_unlogged(move || assets.cancel_download(&key))
        .await
}

#[tauri::command]
#[specta::specta]
pub async fn music_download_rename(
    state: State<'_, AppServices>,
    key: String,
    name: String,
) -> AppResult<MusicDownload> {
    let assets = state.music.assets()?;
    state
        .executor
        .blocking_unlogged(move || assets.rename_download(&key, &name))
        .await
}

#[tauri::command]
#[specta::specta]
pub async fn music_download_delete(state: State<'_, AppServices>, key: String) -> AppResult<()> {
    let music = state.music.clone();
    state
        .executor
        .blocking_unlogged(move || music.delete_download(&key))
        .await
}

#[tauri::command]
#[specta::specta]
pub async fn music_download_delete_many(
    state: State<'_, AppServices>,
    keys: Vec<String>,
) -> AppResult<()> {
    let music = state.music.clone();
    state
        .executor
        .blocking_unlogged(move || music.delete_downloads(keys))
        .await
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
