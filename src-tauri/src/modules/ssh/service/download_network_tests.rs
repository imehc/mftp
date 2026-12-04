//! Real download acceptance against the explicitly configured loopback fixture.
use super::{AppResult, Arc, Duration, EventSink, Instant, Network, Ordering, SshEvent};
use std::{fs, path::PathBuf, sync::mpsc, thread::JoinHandle};

struct Download {
    net: Network,
    source: PathBuf,
    target: PathBuf,
    remote: String,
}

impl Download {
    fn new(bytes: usize) -> Self {
        let net = Network::new();
        let source = net.fixture.root.join("source");
        let target = net.fixture.root.join("received");
        let remote = format!("{}/source", net.remote);
        fs::write(
            &source,
            (0..bytes).map(|i| (i % 251) as u8).collect::<Vec<_>>(),
        )
        .unwrap();
        net.fixture
            .manager
            .sftp_upload("observer", source.to_str().unwrap(), &remote, None, None)
            .unwrap();
        Self {
            net,
            source,
            target,
            remote,
        }
    }

    fn start(
        &self,
        id: &str,
        pause: bool,
        freeze: bool,
    ) -> (mpsc::Receiver<AppResult<()>>, JoinHandle<()>) {
        let manager = self.net.fixture.manager.clone();
        let controller = manager.clone();
        let frozen = self.net.proxy.freeze.clone();
        let target = self.target.clone();
        let remote = self.remote.clone();
        let id = id.to_owned();
        let (tx, rx) = mpsc::channel();
        let worker = std::thread::spawn(move || {
            let task = id.clone();
            let requested = std::sync::atomic::AtomicBool::new(false);
            let events: EventSink = Arc::new(move |event| {
                if (pause || freeze)
                    && matches!(event, SshEvent::Progress(p) if p.transferred > 0)
                    && !requested.swap(true, Ordering::SeqCst)
                {
                    if pause {
                        controller.pause_transfer(&task).unwrap();
                    }
                    if freeze {
                        frozen.store(1, Ordering::SeqCst);
                    }
                }
            });
            tx.send(manager.sftp_download(
                "session",
                &remote,
                target.to_str().unwrap(),
                Some(&events),
                Some(&id),
            ))
            .unwrap();
        });
        (rx, worker)
    }

    fn temporary(&self) -> PathBuf {
        fs::read_dir(&self.net.fixture.root)
            .unwrap()
            .map(|entry| entry.unwrap().path())
            .find(|path| {
                path.file_name()
                    .unwrap()
                    .to_string_lossy()
                    .contains("mftp-part")
            })
            .expect("download temporary file")
    }

    fn verify(&self) {
        assert_eq!(
            fs::read(&self.target).unwrap(),
            fs::read(&self.source).unwrap()
        );
        assert!(self.net.fixture.manager.transfers.lock().is_empty());
    }
}

#[test]
#[ignore = "requires explicit isolated OrbStack sshd fixture"]
fn orbstack_download_long_pause_resume_keeps_local_bytes_stable_and_matches_source() {
    let download = Download::new(8 * 1024 * 1024);
    download
        .net
        .proxy
        .download_chunk
        .store(256, Ordering::SeqCst);
    let (result, worker) = download.start("download", true, false);
    download.net.wait_paused("download");
    let temporary = download.temporary();
    let size = fs::metadata(&temporary).unwrap().len();
    assert!(size > 0 && size < 8 * 1024 * 1024);
    // Exceed libssh2's internal 60-second SFTP packet timer, not just the
    // application's 30-second IO budget. Paused time must count toward neither.
    std::thread::sleep(Duration::from_secs(65));
    assert_eq!(fs::metadata(&temporary).unwrap().len(), size);
    assert!(!download.target.exists());
    download
        .net
        .proxy
        .download_chunk
        .store(32 * 1024, Ordering::SeqCst);
    download
        .net
        .fixture
        .manager
        .resume_transfer("download")
        .unwrap();
    result
        .recv_timeout(Duration::from_secs(20))
        .unwrap()
        .unwrap();
    worker.join().unwrap();
    download.verify();
    assert_eq!(download.net.proxy.connections.load(Ordering::SeqCst), 1);
    assert!(!temporary.exists());
}

#[test]
#[ignore = "requires explicit isolated OrbStack sshd fixture"]
fn orbstack_download_cancel_while_paused_preserves_existing_destination() {
    let download = Download::new(8 * 1024 * 1024);
    fs::write(&download.target, b"existing destination").unwrap();
    let (result, worker) = download.start("cancel-download", true, false);
    download.net.wait_paused("cancel-download");
    let temporary = download.temporary();
    download
        .net
        .fixture
        .manager
        .cancel_transfer("cancel-download");
    let error = result
        .recv_timeout(Duration::from_secs(7))
        .unwrap()
        .unwrap_err();
    worker.join().unwrap();
    assert_eq!(error.code, "sftp:transfer_cancelled");
    assert_eq!(fs::read(&download.target).unwrap(), b"existing destination");
    assert!(!temporary.exists());
    assert!(download.net.fixture.manager.transfers.lock().is_empty());
}

#[test]
#[ignore = "requires explicit isolated OrbStack sshd fixture"]
fn orbstack_download_blackhole_pause_cancel_timeout_and_explicit_retry() {
    for action in ["pause", "cancel", "timeout"] {
        let download = Download::new(8 * 1024 * 1024);
        fs::write(&download.target, b"keep until success").unwrap();
        let (result, worker) = download.start("blocked-download", false, true);
        let deadline = Instant::now() + Duration::from_secs(10);
        while download.net.proxy.freeze.load(Ordering::SeqCst) != 1 {
            assert!(Instant::now() < deadline);
            std::thread::sleep(Duration::from_millis(5));
        }
        // Exhaust any already received packets so control hits blocked SDK IO.
        std::thread::sleep(Duration::from_millis(200));
        let start = Instant::now();
        let expected = match action {
            "pause" => {
                let error = download
                    .net
                    .fixture
                    .manager
                    .pause_transfer_confirmed("blocked-download")
                    .unwrap_err();
                assert_eq!(error.code, "sftp:pause_timed_out");
                "sftp:pause_timed_out"
            }
            "cancel" => {
                download
                    .net
                    .fixture
                    .manager
                    .cancel_transfer("blocked-download");
                "sftp:cancel_timed_out"
            }
            _ => "ssh:timed_out",
        };
        let budget = if action == "timeout" { 33 } else { 7 };
        let error = result
            .recv_timeout(Duration::from_secs(budget))
            .unwrap()
            .unwrap_err();
        worker.join().unwrap();
        if action == "timeout" {
            assert!(matches!(
                error.code.as_str(),
                "ssh:timed_out" | "io:timed_out"
            ));
        } else {
            assert_eq!(error.code, expected);
        }
        assert!(start.elapsed() < Duration::from_secs(budget));
        assert_eq!(fs::read(&download.target).unwrap(), b"keep until success");
        assert!(download.net.fixture.manager.transfers.lock().is_empty());
        assert_eq!(download.net.proxy.connections.load(Ordering::SeqCst), 1);
        download.net.proxy.freeze.store(0, Ordering::SeqCst);
        let (result, worker) = download.start("retry-download", false, false);
        result
            .recv_timeout(Duration::from_secs(20))
            .unwrap()
            .unwrap();
        worker.join().unwrap();
        download.verify();
    }
}

#[test]
#[ignore = "requires explicit isolated OrbStack sshd fixture"]
fn orbstack_download_empty_file_and_missing_remote_preserve_destination() {
    let download = Download::new(0);
    let (result, worker) = download.start("empty", false, false);
    result
        .recv_timeout(Duration::from_secs(10))
        .unwrap()
        .unwrap();
    worker.join().unwrap();
    download.verify();
    fs::write(&download.target, b"existing").unwrap();
    let result = download.net.fixture.manager.sftp_download(
        "session",
        &format!("{}.missing", download.remote),
        download.target.to_str().unwrap(),
        None,
        Some("missing"),
    );
    assert!(result.is_err());
    assert_eq!(fs::read(&download.target).unwrap(), b"existing");
}

#[test]
#[ignore = "requires explicit isolated OrbStack sshd fixture"]
fn orbstack_download_changed_remote_prefix_is_rejected_before_resume() {
    let download = Download::new(8 * 1024 * 1024);
    let (result, worker) = download.start("changed-download", true, false);
    download.net.wait_paused("changed-download");
    download
        .net
        .fixture
        .manager
        .exec(
            "observer",
            &format!(
                "printf x | dd of='{}' bs=1 count=1 conv=notrunc 2>/dev/null",
                download.remote
            ),
        )
        .unwrap();
    download
        .net
        .fixture
        .manager
        .resume_transfer("changed-download")
        .unwrap();
    let error = result
        .recv_timeout(Duration::from_secs(20))
        .unwrap()
        .unwrap_err();
    worker.join().unwrap();
    assert_eq!(error.code, "sftp:source_changed");
    assert!(!download.target.exists());
}
