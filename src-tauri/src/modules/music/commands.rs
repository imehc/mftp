use super::{
    artwork_search::ArtworkSearchClient, assets_repo::MusicAssetRepository, bilibili::Bilibili,
    invalid, lyrics::LyricsClient, lyrics_repo::MusicLyricsRepository, model::*,
    repository::MusicRepository, service::LIBRARY_EVENT,
};
use crate::{
    adapters::activity_log::StorageActivityLog, app::services::AppServices, error::AppResult,
};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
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
    let storage = state.storage.clone();
    state
        .executor
        .blocking_unlogged(move || {
            let updated = assets.rename_download(&key, &name)?;
            let _ = MusicLyricsRepository(storage).clear_negative_cache(&key);
            Ok(updated)
        })
        .await
}

#[tauri::command]
#[specta::specta]
pub async fn music_download_update_metadata(
    state: State<'_, AppServices>,
    mut input: MusicDownloadMetadataInput,
) -> AppResult<MusicDownload> {
    let assets = state.music.assets()?;
    let diagnostics = state.diagnostics.clone();
    let storage = state.storage.clone();
    state
        .executor
        .blocking_unlogged(move || {
            if input.artwork_base64.is_none() && !input.clear_artwork {
                if let Some(remote_url) = input.artwork_url.take() {
                    let trimmed = remote_url.trim();
                    if !trimmed.is_empty() {
                        let client = ArtworkSearchClient::new(
                            diagnostics,
                            Arc::new(StorageActivityLog(storage.clone())),
                        )?;
                        let bytes = client.fetch_image_bytes(trimmed)?;
                        input.artwork_base64 = Some(BASE64.encode(bytes));
                    }
                }
            }
            let reset_miss = input.display_name.is_some() || input.creator.is_some();
            let key = input.key.clone();
            let updated = assets.update_download_metadata(input)?;
            if reset_miss {
                let _ = MusicLyricsRepository(storage).clear_negative_cache(&key);
            }
            Ok(updated)
        })
        .await
}

#[tauri::command]
#[specta::specta]
pub async fn music_artwork_search(
    state: State<'_, AppServices>,
    title: String,
    artist: String,
) -> AppResult<Vec<MusicArtworkCandidate>> {
    let diagnostics = state.diagnostics.clone();
    let storage = state.storage.clone();
    state
        .executor
        .blocking_unlogged(move || {
            let client =
                ArtworkSearchClient::new(diagnostics, Arc::new(StorageActivityLog(storage)))?;
            client.search(&title, &artist)
        })
        .await
}

#[tauri::command]
#[specta::specta]
pub async fn music_download_artwork(
    state: State<'_, AppServices>,
    key: String,
) -> AppResult<Option<String>> {
    let repo = MusicAssetRepository(state.storage.clone());
    state
        .executor
        .blocking_unlogged(move || repo.custom_artwork_data_url(&key))
        .await
}

#[tauri::command]
#[specta::specta]
pub async fn music_lyrics_get(
    state: State<'_, AppServices>,
    key: String,
) -> AppResult<Option<MusicLyrics>> {
    let repo = MusicLyricsRepository(state.storage.clone());
    state
        .executor
        .blocking_unlogged(move || repo.get(&key))
        .await
}

#[tauri::command]
#[specta::specta]
pub async fn music_lyrics_search(
    state: State<'_, AppServices>,
    title: String,
    artist: String,
    duration_seconds: Option<f64>,
) -> AppResult<Vec<MusicLyricsCandidate>> {
    let diagnostics = state.diagnostics.clone();
    let storage = state.storage.clone();
    state
        .executor
        .blocking_unlogged(move || {
            let client = LyricsClient::new(diagnostics, Arc::new(StorageActivityLog(storage)))?;
            client.search(&title, &artist, duration_seconds)
        })
        .await
}

#[tauri::command]
#[specta::specta]
pub async fn music_lyrics_auto_match(
    state: State<'_, AppServices>,
    key: String,
    title: String,
    artist: String,
    duration_seconds: Option<f64>,
) -> AppResult<Option<MusicLyrics>> {
    let diagnostics = state.diagnostics.clone();
    let storage = state.storage.clone();
    state
        .executor
        .blocking_unlogged(move || {
            let repo = MusicLyricsRepository(storage.clone());
            if let Some(existing) = repo.get(&key)? {
                return Ok(Some(existing));
            }
            let client = LyricsClient::new(diagnostics, Arc::new(StorageActivityLog(storage)))?;
            match client.auto_match(&title, &artist, duration_seconds)? {
                Some(best) => {
                    let saved = repo.save(MusicLyricsSaveInput {
                        key,
                        synced_lyrics: best.synced_lyrics,
                        plain_lyrics: best.plain_lyrics,
                        source: best.source,
                        matched_title: Some(best.title),
                        matched_artist: Some(best.artist),
                        offset_ms: Some(0),
                    })?;
                    Ok(Some(saved))
                }
                None => {
                    let saved = repo.save(MusicLyricsSaveInput {
                        key,
                        synced_lyrics: None,
                        plain_lyrics: None,
                        source: MusicLyricsSource::None,
                        matched_title: Some(title),
                        matched_artist: Some(artist),
                        offset_ms: Some(0),
                    })?;
                    Ok(Some(saved))
                }
            }
        })
        .await
}

#[tauri::command]
#[specta::specta]
pub async fn music_lyrics_save(
    state: State<'_, AppServices>,
    input: MusicLyricsSaveInput,
) -> AppResult<MusicLyrics> {
    let repo = MusicLyricsRepository(state.storage.clone());
    state
        .executor
        .blocking_unlogged(move || repo.save(input))
        .await
}

#[tauri::command]
#[specta::specta]
pub async fn music_lyrics_delete(state: State<'_, AppServices>, key: String) -> AppResult<()> {
    let repo = MusicLyricsRepository(state.storage.clone());
    state
        .executor
        .blocking_unlogged(move || repo.delete(&key))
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
