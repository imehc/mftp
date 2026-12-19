use super::*;
use std::{
    fs::File,
    io::Write,
    path::Path,
    sync::atomic::AtomicUsize,
    time::{Duration, Instant},
};

struct MockFetcher {
    resolve_calls: AtomicUsize,
    download_calls: AtomicUsize,
    payload: Vec<u8>,
    pause_gate: Option<Arc<(Mutex<bool>, Condvar)>>,
    started_gate: Option<Arc<(Mutex<bool>, Condvar)>>,
}

impl MockFetcher {
    fn new(payload: &[u8]) -> Self {
        Self {
            resolve_calls: AtomicUsize::new(0),
            download_calls: AtomicUsize::new(0),
            payload: payload.to_vec(),
            pause_gate: None,
            started_gate: None,
        }
    }

    fn with_gates(
        payload: &[u8],
        started: Arc<(Mutex<bool>, Condvar)>,
        pause: Arc<(Mutex<bool>, Condvar)>,
    ) -> Self {
        Self {
            resolve_calls: AtomicUsize::new(0),
            download_calls: AtomicUsize::new(0),
            payload: payload.to_vec(),
            pause_gate: Some(pause),
            started_gate: Some(started),
        }
    }
}

impl AudioFetcher for MockFetcher {
    fn resolve(&self, track: &MusicTrack) -> AppResult<(MusicTrack, MusicStream)> {
        self.resolve_calls.fetch_add(1, Ordering::SeqCst);
        Ok((
            track.clone(),
            MusicStream {
                url: "https://example.invalid/audio.m4a".into(),
                backups: vec![],
                initialization: None,
                index_range: None,
                local_path: None,
            },
        ))
    }

    fn download_to_part(
        &self,
        _stream: &MusicStream,
        part: &Path,
        cancel: &AtomicBool,
        on_progress: &mut dyn FnMut(u64, Option<u64>),
    ) -> AppResult<u64> {
        self.download_calls.fetch_add(1, Ordering::SeqCst);
        if let Some(started) = &self.started_gate {
            *started.0.lock() = true;
            started.1.notify_all();
        }
        if let Some(pause) = &self.pause_gate {
            let mut released = pause.0.lock();
            while !*released && !cancel.load(Ordering::Acquire) {
                let _ = pause.1.wait_for(&mut released, Duration::from_millis(20));
            }
        }
        if cancel.load(Ordering::Acquire) {
            return Err(AppError::external(
                "music:cancelled",
                "Audio download cancelled",
            ));
        }
        let mut file = File::create(part)?;
        file.write_all(&self.payload)?;
        file.sync_all()?;
        on_progress(self.payload.len() as u64, Some(self.payload.len() as u64));
        Ok(self.payload.len() as u64)
    }
}

fn sample_track(page: u32) -> MusicTrack {
    MusicTrack {
        source: MusicSource::Bilibili,
        video_id: "BV1xx411c7mD".into(),
        part_id: format!("10{page}"),
        title: format!("Track {page}"),
        creator: "Artist".into(),
        artwork_url: String::new(),
        duration_seconds: 120.0,
        page,
    }
}

fn wait_until(cond: impl Fn() -> bool) {
    let deadline = Instant::now() + Duration::from_secs(3);
    while !cond() {
        assert!(Instant::now() < deadline, "timed out waiting for condition");
        std::thread::sleep(Duration::from_millis(10));
    }
}

#[test]
fn download_promotes_existing_cache_with_zero_network_and_is_idempotent() {
    let root = std::env::temp_dir().join(format!("mftp-dl-cache-{}", uuid::Uuid::new_v4()));
    let storage = Storage::new(root.clone()).expect("storage");
    let ops = Arc::new(Operations::with_reset_gate(storage.reset_gate()));
    let fetcher = Arc::new(MockFetcher::new(b"cached-audio-bytes"));
    let events = Arc::new(Mutex::new(Vec::<MusicDownloadEvent>::new()));
    let events_sink = events.clone();
    let coordinator = MusicAssetCoordinator::with_fetcher(
        storage.clone(),
        ops,
        fetcher.clone(),
        Arc::new(move |ev| events_sink.lock().push(ev)),
        Arc::new(|| {}),
    )
    .expect("coordinator");

    let track = sample_track(1);
    let prefetched = MusicStream {
        url: "https://example.invalid/prefetched.m4a".into(),
        backups: vec![],
        initialization: None,
        index_range: None,
        local_path: None,
    };
    coordinator.enqueue_cache(track.clone(), Some(prefetched));
    wait_until(|| {
        coordinator
            .repo()
            .has_valid_cache(&track.key())
            .ok()
            .flatten()
            .is_some()
    });
    // Prefetched stream reused: 0 resolve calls, 1 download call for cache.
    assert_eq!(fetcher.resolve_calls.load(Ordering::SeqCst), 0);
    assert_eq!(fetcher.download_calls.load(Ordering::SeqCst), 1);

    // Clicking download promotes the cached file directly with zero extra network calls.
    let result = coordinator.download(track.clone()).expect("promote");
    assert_eq!(result.status, MusicDownloadStatus::Completed);
    assert!(result.from_cache);
    assert!(result.download.is_some());
    assert_eq!(fetcher.resolve_calls.load(Ordering::SeqCst), 0);
    assert_eq!(fetcher.download_calls.load(Ordering::SeqCst), 1);

    // Second click is idempotent.
    let second = coordinator.download(track.clone()).expect("idempotent");
    assert_eq!(second.status, MusicDownloadStatus::Completed);
    assert!(!second.from_cache);
    assert_eq!(fetcher.download_calls.load(Ordering::SeqCst), 1);

    // Cache record was cleaned when promoted so no duplicate exists.
    assert!(coordinator
        .repo()
        .has_valid_cache(&track.key())
        .expect("check cache")
        .is_none());

    coordinator.shutdown();
    fs::remove_dir_all(root).expect("cleanup");
}

#[test]
fn clicking_download_upgrades_in_flight_cache_without_duplicate_stream() {
    let root = std::env::temp_dir().join(format!("mftp-dl-upgrade-{}", uuid::Uuid::new_v4()));
    let storage = Storage::new(root.clone()).expect("storage");
    let ops = Arc::new(Operations::with_reset_gate(storage.reset_gate()));
    let started = Arc::new((Mutex::new(false), Condvar::new()));
    let pause = Arc::new((Mutex::new(false), Condvar::new()));
    let fetcher = Arc::new(MockFetcher::with_gates(
        b"upgraded-audio",
        started.clone(),
        pause.clone(),
    ));
    let events = Arc::new(Mutex::new(Vec::<MusicDownloadEvent>::new()));
    let events_sink = events.clone();
    let coordinator = MusicAssetCoordinator::with_fetcher(
        storage.clone(),
        ops,
        fetcher.clone(),
        Arc::new(move |ev| events_sink.lock().push(ev)),
        Arc::new(|| {}),
    )
    .expect("coordinator");

    let track = sample_track(2);
    coordinator.enqueue_cache(track.clone(), None);
    {
        let mut s = started.0.lock();
        while !*s {
            started.1.wait(&mut s);
        }
    }

    // Upgrade the in-flight cache task to a user download.
    let res = coordinator.download(track.clone()).expect("upgrade");
    assert_eq!(res.status, MusicDownloadStatus::Downloading);
    assert!(!res.from_cache);

    // Release the stream and wait for completion.
    *pause.0.lock() = true;
    pause.1.notify_all();
    wait_until(|| {
        coordinator
            .repo()
            .get_download(&track.key())
            .ok()
            .flatten()
            .is_some()
    });

    assert_eq!(fetcher.download_calls.load(Ordering::SeqCst), 1);
    assert!(events
        .lock()
        .iter()
        .any(|e| e.key == track.key() && e.status == MusicDownloadStatus::Completed));

    coordinator.shutdown();
    fs::remove_dir_all(root).expect("cleanup");
}

#[test]
fn cancel_download_cleans_part_and_leaves_no_partial_record() {
    let root = std::env::temp_dir().join(format!("mftp-dl-cancel-{}", uuid::Uuid::new_v4()));
    let storage = Storage::new(root.clone()).expect("storage");
    let ops = Arc::new(Operations::with_reset_gate(storage.reset_gate()));
    let started = Arc::new((Mutex::new(false), Condvar::new()));
    let pause = Arc::new((Mutex::new(false), Condvar::new()));
    let fetcher = Arc::new(MockFetcher::with_gates(
        b"never-committed",
        started.clone(),
        pause.clone(),
    ));
    let events = Arc::new(Mutex::new(Vec::<MusicDownloadEvent>::new()));
    let events_sink = events.clone();
    let coordinator = MusicAssetCoordinator::with_fetcher(
        storage.clone(),
        ops,
        fetcher,
        Arc::new(move |ev| events_sink.lock().push(ev)),
        Arc::new(|| {}),
    )
    .expect("coordinator");

    let track = sample_track(3);
    let res = coordinator.download(track.clone()).expect("start");
    assert_eq!(res.status, MusicDownloadStatus::Downloading);
    {
        let mut s = started.0.lock();
        while !*s {
            started.1.wait(&mut s);
        }
    }

    coordinator.cancel_download(&track.key()).expect("cancel");
    wait_until(|| {
        events
            .lock()
            .iter()
            .any(|e| e.key == track.key() && e.status == MusicDownloadStatus::Cancelled)
    });
    assert!(coordinator
        .repo()
        .get_download(&track.key())
        .expect("read")
        .is_none());

    // No lingering .part files in tmp/ or downloads/.
    let leftover_tmp = fs::read_dir(coordinator.repo().paths().tmp_dir())
        .map(|entries| entries.count())
        .unwrap_or(0);
    let leftover_dl = fs::read_dir(coordinator.repo().paths().downloads_dir())
        .map(|entries| entries.count())
        .unwrap_or(0);
    assert_eq!(leftover_tmp, 0);
    assert_eq!(leftover_dl, 0);

    coordinator.shutdown();
    fs::remove_dir_all(root).expect("cleanup");
}
