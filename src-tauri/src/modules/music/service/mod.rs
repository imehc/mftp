mod actions;
mod native_inbox;
mod queue;
mod worker;

use worker::Worker;

use super::{
    artwork_search::ArtworkSearchClient,
    assets_repo::LocalAudioKind,
    bilibili::Bilibili,
    downloader::{MusicAssetCoordinator, DOWNLOAD_EVENT},
    invalid,
    lyrics::LyricsClient,
    model::*,
    repository::{reorder, MusicRepository},
};
use crate::{
    adapters::{
        activity_log::StorageActivityLog,
        music::{Listener, NativeEvent, Player, QueueCapabilities},
    },
    core::{
        diagnostics::Diagnostics,
        operations::{OperationLease, Operations},
    },
    error::{AppError, AppResult},
    storage::Storage,
};
use parking_lot::Mutex;
use std::{
    sync::{
        mpsc::{self, SyncSender},
        Arc,
    },
    thread::JoinHandle,
    time::{Duration, Instant},
};
use tauri::Emitter;

pub(crate) const STATE_EVENT: &str = "music://state";
pub(crate) const PROGRESS_EVENT: &str = "music://progress";
pub(crate) const LIBRARY_EVENT: &str = "music://library";

enum Work {
    Action(MusicAction),
    Enqueue(Vec<MusicTrack>, MusicEnqueueMode),
}

type ResolvedTrack = (MusicTrack, MusicStream, Option<LocalAudioKind>);

enum Message {
    Work(
        Work,
        tokio::sync::oneshot::Sender<AppResult<MusicSnapshot>>,
        OperationLease,
    ),
    NativeWake,
    Resolved(u32, Box<AppResult<ResolvedTrack>>, OperationLease),
    ReleaseLocalPlayback(Option<Vec<String>>, mpsc::SyncSender<()>),
    Shutdown,
}

#[derive(Default)]
pub(crate) struct MusicService {
    state: Arc<Mutex<MusicSnapshot>>,
    tx: Option<SyncSender<Message>>,
    worker: Mutex<Option<JoinHandle<()>>>,
    operations: Option<Arc<Operations>>,
    assets: Option<Arc<MusicAssetCoordinator>>,
    /// Lazily initialized shared HTTP clients so WBI identity caching and
    /// connection pools persist across searches, lyrics, and artwork lookups
    /// without slowing down application startup.
    bilibili: Mutex<Option<Arc<Bilibili>>>,
    lyrics_client: Mutex<Option<Arc<LyricsClient>>>,
    artwork_client: Mutex<Option<Arc<ArtworkSearchClient>>>,
}

impl MusicService {
    pub(crate) fn install(
        app: &tauri::AppHandle,
        storage: Storage,
        operations: Arc<Operations>,
        diagnostics: Arc<Diagnostics>,
    ) -> AppResult<Arc<Self>> {
        let repository = MusicRepository(storage.clone());
        let snapshot = if storage.reset_is_pending() {
            MusicSnapshot::default()
        } else {
            repository.restore()?
        };
        let state = Arc::new(Mutex::new(snapshot));
        let activity_shared = Arc::new(StorageActivityLog(storage.clone()));
        let assets = MusicAssetCoordinator::install(
            storage.clone(),
            operations.clone(),
            diagnostics.clone(),
            activity_shared.clone(),
            {
                let app = app.clone();
                Arc::new(move |event| {
                    let _ = app.emit(DOWNLOAD_EVENT, &event);
                })
            },
            {
                let app = app.clone();
                Arc::new(move || {
                    let _ = app.emit(LIBRARY_EVENT, ());
                })
            },
        )?;
        let (tx, rx) = mpsc::sync_channel(64);
        let (sender, shared, app, ops, assets_worker) = (
            tx.clone(),
            state.clone(),
            app.clone(),
            operations.clone(),
            assets.clone(),
        );
        let worker = std::thread::Builder::new()
            .name("music-session".into())
            .spawn(move || {
                let activity = activity_shared;
                let source = match Bilibili::new(diagnostics.clone(), activity.clone()) {
                    Ok(source) => source,
                    Err(error) => {
                        shared.lock().error = Some(error);
                        return;
                    }
                };
                let inbox = Arc::new(Mutex::new(native_inbox::NativeInbox::default()));
                let listener: Listener = Arc::new({
                    let sender = sender.clone();
                    let inbox = inbox.clone();
                    move |event| {
                        inbox.lock().push(event);
                        let _ = sender.try_send(Message::NativeWake);
                    }
                });
                let mut worker = Worker {
                    app,
                    state: shared,
                    tx: sender,
                    repository,
                    source,
                    assets: assets_worker,
                    operations: ops,
                    diagnostics,
                    activity,
                    listener,
                    inbox,
                    player: None,
                    resolvers: Vec::new(),
                    generation: 0,
                    seek_epoch: 0,
                    pending: false,
                    playing: false,
                    loaded: false,
                    counted: false,
                    initial_position: 0.0,
                    retried: false,
                    skip_local_retry: false,
                    saved: Instant::now(),
                    playback_lease: None,
                    current_local_kind: None,
                    current_stream: None,
                    sleep_deadline: None,
                };
                worker.run(rx);
            })?;
        Ok(Arc::new(Self {
            state,
            tx: Some(tx),
            worker: Mutex::new(Some(worker)),
            operations: Some(operations),
            assets: Some(assets),
            bilibili: Mutex::new(None),
            lyrics_client: Mutex::new(None),
            artwork_client: Mutex::new(None),
        }))
    }

    pub(crate) fn bilibili(
        &self,
        diagnostics: &Arc<Diagnostics>,
        storage: &Storage,
    ) -> AppResult<Arc<Bilibili>> {
        let mut slot = self.bilibili.lock();
        if let Some(client) = slot.as_ref() {
            return Ok(client.clone());
        }
        let client = Arc::new(Bilibili::new(
            diagnostics.clone(),
            Arc::new(StorageActivityLog(storage.clone())),
        )?);
        *slot = Some(client.clone());
        Ok(client)
    }

    pub(crate) fn lyrics_client(
        &self,
        diagnostics: &Arc<Diagnostics>,
        storage: &Storage,
    ) -> AppResult<Arc<LyricsClient>> {
        let mut slot = self.lyrics_client.lock();
        if let Some(client) = slot.as_ref() {
            return Ok(client.clone());
        }
        let client = Arc::new(LyricsClient::new(
            diagnostics.clone(),
            Arc::new(StorageActivityLog(storage.clone())),
        )?);
        *slot = Some(client.clone());
        Ok(client)
    }

    pub(crate) fn artwork_client(
        &self,
        diagnostics: &Arc<Diagnostics>,
        storage: &Storage,
    ) -> AppResult<Arc<ArtworkSearchClient>> {
        let mut slot = self.artwork_client.lock();
        if let Some(client) = slot.as_ref() {
            return Ok(client.clone());
        }
        let client = Arc::new(ArtworkSearchClient::new(
            diagnostics.clone(),
            Arc::new(StorageActivityLog(storage.clone())),
        )?);
        *slot = Some(client.clone());
        Ok(client)
    }

    pub(crate) fn snapshot(&self) -> MusicSnapshot {
        self.state.lock().clone()
    }

    pub(crate) fn is_busy(&self) -> AppResult<bool> {
        Ok(
            !self.state.lock().queue.is_empty()
                || self.assets.as_ref().is_some_and(|a| a.is_busy()),
        )
    }

    pub(crate) fn assets(&self) -> AppResult<Arc<MusicAssetCoordinator>> {
        self.assets.clone().ok_or_else(unavailable)
    }

    pub(crate) fn clear_cache(&self, storage: &Storage) -> AppResult<u32> {
        if let Some(assets) = &self.assets {
            assets.clear_cache(|| self.release_local_playback(None))
        } else {
            storage.clear_music_cache()
        }
    }

    pub(crate) fn delete_download(&self, key: &str) -> AppResult<()> {
        self.delete_downloads(vec![key.to_owned()])
    }

    pub(crate) fn delete_downloads(&self, keys: Vec<String>) -> AppResult<()> {
        let assets = self.assets()?;
        let release_keys = keys.clone();
        assets.delete_downloads(&keys, || self.release_local_playback(Some(release_keys)))
    }

    fn release_local_playback(&self, download_keys: Option<Vec<String>>) {
        let Some(tx) = &self.tx else {
            return;
        };
        let (reply_tx, reply_rx) = mpsc::sync_channel(1);
        if tx
            .send(Message::ReleaseLocalPlayback(download_keys, reply_tx))
            .is_ok()
        {
            let _ = reply_rx.recv_timeout(Duration::from_secs(2));
        }
    }

    async fn request(&self, work: Work) -> AppResult<MusicSnapshot> {
        let lease = self.operations.as_ref().ok_or_else(unavailable)?.begin()?;
        let (tx, rx) = tokio::sync::oneshot::channel();
        self.tx
            .as_ref()
            .ok_or_else(unavailable)?
            .try_send(Message::Work(work, tx, lease))
            .map_err(|_| unavailable())?;
        rx.await.map_err(|_| unavailable())?
    }

    pub(crate) async fn action(&self, action: MusicAction) -> AppResult<MusicSnapshot> {
        self.request(Work::Action(action)).await
    }

    pub(crate) async fn enqueue(
        &self,
        tracks: Vec<MusicTrack>,
        mode: MusicEnqueueMode,
    ) -> AppResult<MusicSnapshot> {
        self.request(Work::Enqueue(tracks, mode)).await
    }

    pub(crate) fn shutdown(&self) {
        if let Some(assets) = &self.assets {
            assets.shutdown();
        }
        if let Some(tx) = &self.tx {
            let _ = tx.send(Message::Shutdown);
        }
        if let Some(worker) = self.worker.lock().take() {
            if worker.join().is_err() {
                crate::runtime_log!("Music session worker failed");
            }
        }
    }
}

fn unavailable() -> AppError {
    AppError::external("music:player", "Music session unavailable or busy")
}

#[cfg(test)]
pub(crate) use actions::next_index;

#[cfg(test)]
#[path = "service_tests.rs"]
mod tests;
