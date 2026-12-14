use super::{
    assets::{file_name_for_key, finalize_part, part_path},
    assets_repo::MusicAssetRepository,
    bilibili::Bilibili,
    model::*,
    repository::validate_track,
};
use crate::{
    core::{
        activity::ActivitySink,
        diagnostics::Diagnostics,
        operations::{OperationLease, Operations},
    },
    error::{AppError, AppResult},
    storage::Storage,
};
use parking_lot::{Condvar, Mutex};
use std::{
    collections::{HashMap, HashSet, VecDeque},
    fs,
    io::ErrorKind,
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
    thread::JoinHandle,
};

#[path = "downloader_http.rs"]
mod http;
pub(crate) use http::AudioFetcher;
use http::BilibiliFetcher;

pub(crate) const DOWNLOAD_EVENT: &str = "music://download";
const MAX_CACHE_QUEUE: usize = 16;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum TaskTarget {
    Cache,
    Download,
}

struct ActiveTask {
    track: MusicTrack,
    target: Mutex<TaskTarget>,
    cancel: Arc<AtomicBool>,
    part: Mutex<Option<PathBuf>>,
}

struct State {
    tasks: HashMap<String, Arc<ActiveTask>>,
    cache_queue: VecDeque<(MusicTrack, Option<MusicStream>)>,
    cache_active_key: Option<String>,
    shutting_down: bool,
    download_workers: Vec<JoinHandle<()>>,
}

pub(crate) type DownloadObserver = Arc<dyn Fn(MusicDownloadEvent) + Send + Sync>;
pub(crate) type LibraryNotifier = Arc<dyn Fn() + Send + Sync>;

pub(crate) struct MusicAssetCoordinator {
    storage: Storage,
    repo: MusicAssetRepository,
    operations: Arc<Operations>,
    fetcher: Arc<dyn AudioFetcher>,
    on_download: DownloadObserver,
    on_library: LibraryNotifier,
    state: Arc<Mutex<State>>,
    cache_wake: Arc<Condvar>,
    cache_idle: Arc<Condvar>,
    cache_worker: Mutex<Option<JoinHandle<()>>>,
}

impl MusicAssetCoordinator {
    pub(crate) fn install(
        storage: Storage,
        operations: Arc<Operations>,
        diagnostics: Arc<Diagnostics>,
        activity: Arc<dyn ActivitySink>,
        on_download: DownloadObserver,
        on_library: LibraryNotifier,
    ) -> AppResult<Arc<Self>> {
        let source = Bilibili::new(diagnostics.clone(), activity.clone())?;
        let fetcher = Arc::new(BilibiliFetcher::new(source, diagnostics, activity)?);
        Self::with_fetcher(storage, operations, fetcher, on_download, on_library)
    }

    pub(crate) fn with_fetcher(
        storage: Storage,
        operations: Arc<Operations>,
        fetcher: Arc<dyn AudioFetcher>,
        on_download: DownloadObserver,
        on_library: LibraryNotifier,
    ) -> AppResult<Arc<Self>> {
        let repo = MusicAssetRepository(storage.clone());
        repo.paths().cleanup_stale_parts(&HashSet::new());
        let state = Arc::new(Mutex::new(State {
            tasks: HashMap::new(),
            cache_queue: VecDeque::new(),
            cache_active_key: None,
            shutting_down: false,
            download_workers: Vec::new(),
        }));
        let coordinator = Arc::new(Self {
            storage,
            repo,
            operations,
            fetcher,
            on_download,
            on_library,
            state,
            cache_wake: Arc::new(Condvar::new()),
            cache_idle: Arc::new(Condvar::new()),
            cache_worker: Mutex::new(None),
        });
        let runner = coordinator.clone();
        let handle = std::thread::Builder::new()
            .name("music-cache".into())
            .spawn(move || runner.run_cache_loop())?;
        *coordinator.cache_worker.lock() = Some(handle);
        Ok(coordinator)
    }

    pub(crate) fn repo(&self) -> &MusicAssetRepository {
        &self.repo
    }

    pub(crate) fn is_busy(&self) -> bool {
        let state = self.state.lock();
        state
            .tasks
            .values()
            .any(|task| *task.target.lock() == TaskTarget::Download)
    }

    pub(crate) fn download(self: &Arc<Self>, track: MusicTrack) -> AppResult<MusicDownloadResult> {
        validate_track(&track)?;
        let key = track.key();
        if let Some(existing) = self.repo.get_download(&key)? {
            return Ok(MusicDownloadResult {
                status: MusicDownloadStatus::Completed,
                from_cache: false,
                download: Some(existing),
            });
        }

        // Check in-flight tasks first so an active background cache seamlessly
        // upgrades into a permanent download without starting a duplicate stream.
        {
            let mut state = self.state.lock();
            if state.shutting_down {
                return Err(AppError::external(
                    "music:download",
                    "Music downloader is shutting down",
                ));
            }
            if let Some(existing_task) = state.tasks.get(&key).cloned() {
                let mut target = existing_task.target.lock();
                if *target == TaskTarget::Cache {
                    *target = TaskTarget::Download;
                    drop(target);
                    drop(state);
                    self.emit_download(
                        &key,
                        &existing_task.track,
                        MusicDownloadStatus::Downloading,
                        0,
                        None,
                        None,
                    );
                }
                return Ok(MusicDownloadResult {
                    status: MusicDownloadStatus::Downloading,
                    from_cache: false,
                    download: None,
                });
            }
            state.cache_queue.retain(|(queued, _)| queued.key() != key);
        }

        // Fast path: promote complete cache file locally with zero network I/O.
        if let Some(cached) = self.repo.has_valid_cache(&key)? {
            let (size, _) = self
                .repo
                .paths()
                .promote_cache_to_download(&cached.file_name, cfg!(windows))?;
            let download = self
                .repo
                .upsert_download(&track, None, &cached.file_name, size)?;
            self.emit_download(
                &key,
                &download.track,
                MusicDownloadStatus::Completed,
                size,
                Some(size),
                None,
            );
            (self.on_library)();
            return Ok(MusicDownloadResult {
                status: MusicDownloadStatus::Completed,
                from_cache: true,
                download: Some(download),
            });
        }

        let lease = self.operations.begin()?;
        let task = Arc::new(ActiveTask {
            track: track.clone(),
            target: Mutex::new(TaskTarget::Download),
            cancel: Arc::new(AtomicBool::new(false)),
            part: Mutex::new(None),
        });
        {
            let mut state = self.state.lock();
            if state.shutting_down {
                return Err(AppError::external(
                    "music:download",
                    "Music downloader is shutting down",
                ));
            }
            if state.tasks.contains_key(&key) {
                return Ok(MusicDownloadResult {
                    status: MusicDownloadStatus::Downloading,
                    from_cache: false,
                    download: None,
                });
            }
            state
                .download_workers
                .retain(|worker| !worker.is_finished());
            state.tasks.insert(key.clone(), task.clone());
        }
        self.emit_download(&key, &track, MusicDownloadStatus::Queued, 0, None, None);

        let coordinator = self.clone();
        let worker = std::thread::Builder::new()
            .name("music-download".into())
            .spawn(move || {
                coordinator.execute_task(key, task, None, lease);
            })?;
        self.state.lock().download_workers.push(worker);
        Ok(MusicDownloadResult {
            status: MusicDownloadStatus::Downloading,
            from_cache: false,
            download: None,
        })
    }

    pub(crate) fn cancel_download(&self, key: &str) -> AppResult<()> {
        super::assets::validate_track_key(key)?;
        let state = self.state.lock();
        if let Some(task) = state.tasks.get(key) {
            if *task.target.lock() == TaskTarget::Download {
                task.cancel.store(true, Ordering::Release);
            }
        }
        Ok(())
    }

    pub(crate) fn enqueue_cache(&self, track: MusicTrack, prefetched: Option<MusicStream>) {
        if validate_track(&track).is_err() {
            return;
        }
        let key = track.key();
        if self.repo.get_download(&key).ok().flatten().is_some() {
            return;
        }
        if self.repo.has_valid_cache(&key).ok().flatten().is_some() {
            let _ = self.repo.touch_cache(&key);
            return;
        }
        let mut state = self.state.lock();
        if state.shutting_down
            || state.tasks.contains_key(&key)
            || state
                .cache_queue
                .iter()
                .any(|(queued, _)| queued.key() == key)
        {
            return;
        }
        if state.cache_queue.len() >= MAX_CACHE_QUEUE {
            state.cache_queue.pop_front();
        }
        state.cache_queue.push_back((track, prefetched));
        self.cache_wake.notify_one();
    }

    pub(crate) fn clear_cache(&self, on_before_delete: impl FnOnce()) -> AppResult<u32> {
        {
            let mut state = self.state.lock();
            state.cache_queue.clear();
            for task in state.tasks.values() {
                if *task.target.lock() == TaskTarget::Cache {
                    task.cancel.store(true, Ordering::Release);
                }
            }
            while state
                .cache_active_key
                .as_ref()
                .and_then(|key| state.tasks.get(key))
                .is_some_and(|task| *task.target.lock() == TaskTarget::Cache)
            {
                self.cache_idle.wait(&mut state);
            }
        }
        on_before_delete();
        let cleared = self.storage.clear_music_cache()?;
        (self.on_library)();
        Ok(cleared)
    }

    pub(crate) fn rename_download(&self, key: &str, name: &str) -> AppResult<MusicDownload> {
        let updated = self.repo.rename_download(key, name)?;
        (self.on_library)();
        Ok(updated)
    }

    pub(crate) fn update_download_metadata(
        &self,
        input: MusicDownloadMetadataInput,
    ) -> AppResult<MusicDownload> {
        let updated = self.repo.update_download_metadata(input)?;
        (self.on_library)();
        Ok(updated)
    }

    pub(crate) fn delete_downloads(
        &self,
        keys: &[String],
        on_before_delete: impl FnOnce(),
    ) -> AppResult<()> {
        if keys.is_empty() || keys.len() > super::repository::MAX_TRACKS {
            return Err(super::invalid());
        }
        for key in keys {
            super::assets::validate_track_key(key)?;
            self.cancel_download(key)?;
        }
        on_before_delete();
        for path in self.repo.delete_downloads(keys)? {
            match fs::remove_file(&path) {
                Ok(()) => {}
                Err(err) if err.kind() == ErrorKind::NotFound => {}
                Err(err) => return Err(err.into()),
            }
        }
        (self.on_library)();
        Ok(())
    }

    pub(crate) fn shutdown(&self) {
        let workers = {
            let mut state = self.state.lock();
            state.shutting_down = true;
            state.cache_queue.clear();
            for task in state.tasks.values() {
                task.cancel.store(true, Ordering::Release);
            }
            self.cache_wake.notify_all();
            std::mem::take(&mut state.download_workers)
        };
        if let Some(cache_worker) = self.cache_worker.lock().take() {
            let _ = cache_worker.join();
        }
        for worker in workers {
            let _ = worker.join();
        }
        self.repo.paths().cleanup_stale_parts(&HashSet::new());
    }

    fn run_cache_loop(&self) {
        loop {
            let next = {
                let mut state = self.state.lock();
                while state.cache_queue.is_empty() && !state.shutting_down {
                    self.cache_wake.wait(&mut state);
                }
                if state.shutting_down {
                    break;
                }
                let Some((track, stream)) = state.cache_queue.pop_front() else {
                    continue;
                };
                let key = track.key();
                if state.tasks.contains_key(&key) {
                    continue;
                }
                let task = Arc::new(ActiveTask {
                    track: track.clone(),
                    target: Mutex::new(TaskTarget::Cache),
                    cancel: Arc::new(AtomicBool::new(false)),
                    part: Mutex::new(None),
                });
                state.tasks.insert(key.clone(), task.clone());
                state.cache_active_key = Some(key.clone());
                Some((key, task, stream))
            };
            if let Some((key, task, stream)) = next {
                if let Ok(lease) = self.operations.begin() {
                    self.execute_task(key, task, stream, lease);
                } else {
                    self.state.lock().tasks.remove(&key);
                }
                let mut state = self.state.lock();
                state.cache_active_key = None;
                self.cache_idle.notify_all();
            }
        }
    }

    fn execute_task(
        &self,
        key: String,
        task: Arc<ActiveTask>,
        prefetched: Option<MusicStream>,
        _lease: OperationLease,
    ) {
        let initial_target = *task.target.lock();
        let file_name = file_name_for_key(&key);
        let paths = self.repo.paths();
        if initial_target == TaskTarget::Download {
            self.emit_download(
                &key,
                &task.track,
                MusicDownloadStatus::Downloading,
                0,
                None,
                None,
            );
        }

        let work = (|| -> AppResult<(MusicTrack, PathBuf)> {
            let tmp_dir = paths.ensure_tmp_dir()?;
            let part = part_path(&tmp_dir.join(&file_name));
            *task.part.lock() = Some(part.clone());

            let used_prefetched = prefetched.as_ref().is_some_and(|s| !s.url.is_empty());
            let (resolved_track, stream) = match prefetched {
                Some(stream) if !stream.url.is_empty() => (task.track.clone(), stream),
                _ => self.fetcher.resolve(&task.track)?,
            };

            let attempt = {
                let mut progress = |downloaded: u64, total: Option<u64>| {
                    if *task.target.lock() == TaskTarget::Download {
                        self.emit_download(
                            &key,
                            &resolved_track,
                            MusicDownloadStatus::Downloading,
                            downloaded,
                            total,
                            None,
                        );
                    }
                };
                self.fetcher
                    .download_to_part(&stream, &part, &task.cancel, &mut progress)
            };
            match attempt {
                Ok(_) => Ok((resolved_track, part)),
                Err(error) if error.code != "music:cancelled" && used_prefetched => {
                    // Prefetched stream may have expired; fall back to a fresh resolve once.
                    let (fresh_track, fresh_stream) = self.fetcher.resolve(&task.track)?;
                    let mut progress = |downloaded: u64, total: Option<u64>| {
                        if *task.target.lock() == TaskTarget::Download {
                            self.emit_download(
                                &key,
                                &fresh_track,
                                MusicDownloadStatus::Downloading,
                                downloaded,
                                total,
                                None,
                            );
                        }
                    };
                    self.fetcher.download_to_part(
                        &fresh_stream,
                        &part,
                        &task.cancel,
                        &mut progress,
                    )?;
                    Ok((fresh_track, part))
                }
                Err(error) => Err(error),
            }
        })();

        let final_target = *task.target.lock();
        let result = work.and_then(|(resolved_track, part)| {
            if task.cancel.load(Ordering::Acquire) {
                let _ = fs::remove_file(&part);
                return Err(AppError::external(
                    "music:cancelled",
                    "Audio download cancelled",
                ));
            }
            match final_target {
                TaskTarget::Download => {
                    paths.ensure_downloads_dir()?;
                    let target = paths.download_path(&file_name)?;
                    let size = finalize_part(&part, &target)?;
                    let record =
                        self.repo
                            .upsert_download(&resolved_track, None, &file_name, size)?;
                    // Remove any older cache file if present.
                    if let Ok(cache_path) = paths.cache_path(&file_name) {
                        let _ = fs::remove_file(cache_path);
                    }
                    Ok((Some(record), size))
                }
                TaskTarget::Cache => {
                    paths.ensure_cache_dir()?;
                    let target = paths.cache_path(&file_name)?;
                    let size = finalize_part(&part, &target)?;
                    let evicted =
                        self.repo
                            .record_cache_and_evict(&resolved_track, &file_name, size)?;
                    for path in evicted {
                        let _ = fs::remove_file(path);
                    }
                    Ok((None, size))
                }
            }
        });

        if let Some(part) = task.part.lock().take() {
            if result.is_err() {
                let _ = fs::remove_file(&part);
            }
        }
        self.state.lock().tasks.remove(&key);

        match result {
            Ok((Some(record), size)) => {
                self.emit_download(
                    &key,
                    &record.track,
                    MusicDownloadStatus::Completed,
                    size,
                    Some(size),
                    None,
                );
                (self.on_library)();
            }
            Ok((None, _)) => {
                (self.on_library)();
            }
            Err(error) => {
                if final_target == TaskTarget::Download {
                    let status = if error.code == "music:cancelled" {
                        MusicDownloadStatus::Cancelled
                    } else {
                        MusicDownloadStatus::Failed
                    };
                    self.emit_download(
                        &key,
                        &task.track,
                        status,
                        0,
                        None,
                        (status == MusicDownloadStatus::Failed).then_some(error),
                    );
                } else if error.code != "music:cancelled" {
                    crate::runtime_log!("Music background cache skipped: {}", error.code);
                }
            }
        }
    }

    fn emit_download(
        &self,
        key: &str,
        track: &MusicTrack,
        status: MusicDownloadStatus,
        downloaded_bytes: u64,
        total_bytes: Option<u64>,
        error: Option<AppError>,
    ) {
        (self.on_download)(MusicDownloadEvent {
            key: key.to_owned(),
            track: track.clone(),
            status,
            downloaded_bytes,
            total_bytes,
            error,
        });
    }
}

#[cfg(test)]
#[path = "downloader_tests.rs"]
mod tests;
