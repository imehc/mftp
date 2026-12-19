//! Explicit OrbStack/loopback fixture only. Never read user SSH config or agents.
use super::super::ports::{EventSink, SshEvent};
use super::fault_proxy_tests::Proxy;
use super::test_support::Fixture;
use super::types::{AuthMaterial, AuthMethod, DirectoryTransferMode};
use crate::error::AppResult;
use std::{
    fs,
    path::PathBuf,
    sync::{atomic::Ordering, mpsc, Arc},
    time::{Duration, Instant},
};

#[path = "download_network_tests.rs"]
mod download;

pub(super) struct Network {
    pub(super) fixture: Fixture,
    pub(super) proxy: Proxy,
    pub(super) remote: String,
}

impl Network {
    pub(super) fn new() -> Self {
        let root = PathBuf::from(
            std::env::var("MFTP_TIMEOUT_TEST_FIXTURE").expect("isolated fixture required"),
        );
        assert!(root
            .to_string_lossy()
            .starts_with("/private/tmp/mftp-timeout-qa-"));
        let port: u16 = fs::read_to_string(root.join("port"))
            .unwrap()
            .trim()
            .parse()
            .unwrap();
        let proxy = Proxy::new(port);
        let fixture = Fixture::new();
        let key = fs::read_to_string(root.join("client")).unwrap();
        for (id, port) in [("session", proxy.port), ("observer", port)] {
            fixture.manager.register(
                id,
                AuthMaterial {
                    host: "127.0.0.1".into(),
                    port,
                    username: "qa".into(),
                    method: AuthMethod::Key {
                        private_key: key.clone(),
                        passphrase: None,
                    },
                    identity_files: vec![],
                    host_key_verifier: crate::modules::ssh::known_hosts::accept_any_for_tests(),
                },
            );
        }
        let remote = format!("/tmp/mftp-timeout-{}", uuid::Uuid::new_v4());
        fixture.manager.sftp_mkdir("observer", &remote).unwrap();
        Self {
            fixture,
            proxy,
            remote,
        }
    }

    fn upload(
        &self,
        id: &str,
        pause: bool,
    ) -> (mpsc::Receiver<AppResult<()>>, std::thread::JoinHandle<()>) {
        self.upload_fault(id, pause, false)
    }

    fn upload_fault(
        &self,
        id: &str,
        pause: bool,
        freeze_write: bool,
    ) -> (mpsc::Receiver<AppResult<()>>, std::thread::JoinHandle<()>) {
        let source = self.fixture.root.join(id);
        let payload: Vec<u8> = (0..8 * 1024 * 1024).map(|i| (i % 251) as u8).collect();
        fs::write(&source, payload).unwrap();
        let manager = self.fixture.manager.clone();
        let remote = format!("{}/{id}", self.remote);
        let id = id.to_owned();
        let freeze = self.proxy.freeze.clone();
        let (tx, rx) = mpsc::channel();
        let worker = std::thread::spawn(move || {
            let target = manager.clone();
            let task = id.clone();
            let requested = std::sync::atomic::AtomicBool::new(false);
            let events: EventSink = Arc::new(move |event| {
                if (pause || freeze_write)
                    && matches!(event, SshEvent::Progress(progress) if progress.transferred > 0)
                    && !requested.swap(true, Ordering::SeqCst)
                {
                    if pause {
                        target.pause_transfer(&task).unwrap();
                    }
                    if freeze_write {
                        freeze.store(1, Ordering::SeqCst);
                    }
                }
            });
            let result = manager.sftp_upload(
                "session",
                source.to_str().unwrap(),
                &remote,
                Some(&events),
                Some(&id),
            );
            tx.send(result).unwrap();
        });
        (rx, worker)
    }

    fn wait_paused(&self, id: &str) {
        let deadline = Instant::now() + Duration::from_secs(15);
        loop {
            if self
                .fixture
                .manager
                .transfer_states(&[id.into()])
                .iter()
                .any(|state| state.paused)
            {
                return;
            }
            assert!(Instant::now() < deadline, "pause was not confirmed");
            std::thread::sleep(Duration::from_millis(10));
        }
    }

    fn compare(&self, name: &str) {
        let download = self.fixture.root.join(format!("{name}.download"));
        self.fixture
            .manager
            .sftp_download(
                "observer",
                &format!("{}/{name}", self.remote),
                download.to_str().unwrap(),
                None,
                None,
            )
            .unwrap();
        assert_eq!(
            fs::read(download).unwrap(),
            fs::read(self.fixture.root.join(name)).unwrap()
        );
    }
}

#[test]
#[ignore = "requires explicit isolated OrbStack sshd fixture"]
fn orbstack_pause_resume_checks_content_and_releases_all_workers() {
    let net = Network::new();
    let (result, worker) = net.upload("resume", true);
    net.wait_paused("resume");
    let manager = &net.fixture.manager;
    let sizes = || {
        manager
            .sftp_list("observer", &net.remote)
            .unwrap()
            .iter()
            .map(|entry| entry.size)
            .sum::<u64>()
    };
    let size = sizes();
    assert!(size > 0 && size < 8 * 1024 * 1024);
    std::thread::sleep(Duration::from_millis(300));
    assert_eq!(sizes(), size, "confirmed pause still wrote bytes");
    manager.resume_transfer("resume").unwrap();
    result
        .recv_timeout(Duration::from_secs(20))
        .unwrap()
        .unwrap();
    worker.join().unwrap();
    net.compare("resume");
    assert!(manager.transfers.lock().is_empty());
    assert_eq!(
        net.proxy.connections.load(Ordering::SeqCst),
        1,
        "resume reauthenticated"
    );
}

#[test]
#[ignore = "requires explicit isolated OrbStack sshd fixture"]
fn orbstack_pause_during_pipelined_write_drains_the_batch_before_resume() {
    let net = Network::new();
    net.proxy.upload_chunk.store(1024, Ordering::SeqCst);
    let (result, worker) = net.upload("pipeline", false);
    let manager = &net.fixture.manager;
    let size = || {
        manager
            .sftp_list("observer", &net.remote)
            .unwrap()
            .iter()
            .map(|entry| entry.size)
            .sum::<u64>()
    };
    let deadline = Instant::now() + Duration::from_secs(10);
    while size() == 0 {
        assert!(Instant::now() < deadline);
        std::thread::sleep(Duration::from_millis(5));
    }
    manager.pause_transfer_confirmed("pipeline").unwrap();
    let paused_size = size();
    assert_eq!(
        paused_size % super::transfer_io::SFTP_TRANSFER_BUFFER_SIZE as u64,
        0,
        "pause left part of a pipelined write unacknowledged"
    );
    std::thread::sleep(Duration::from_millis(300));
    assert_eq!(size(), paused_size);
    net.proxy.upload_chunk.store(32 * 1024, Ordering::SeqCst);
    manager.resume_transfer("pipeline").unwrap();
    result
        .recv_timeout(Duration::from_secs(20))
        .unwrap()
        .unwrap();
    worker.join().unwrap();
    net.compare("pipeline");
    assert!(manager.transfers.lock().is_empty());
    assert_eq!(net.proxy.connections.load(Ordering::SeqCst), 1);
}

#[test]
#[ignore = "requires explicit isolated OrbStack sshd fixture"]
fn orbstack_changed_source_is_rejected_without_publishing_target() {
    let net = Network::new();
    let (result, worker) = net.upload("changed", true);
    net.wait_paused("changed");
    fs::write(net.fixture.root.join("changed"), b"different source").unwrap();
    net.fixture.manager.resume_transfer("changed").unwrap();
    let error = result
        .recv_timeout(Duration::from_secs(10))
        .unwrap()
        .unwrap_err();
    worker.join().unwrap();
    assert_eq!(error.code, "sftp:source_changed");
    assert!(!net
        .fixture
        .manager
        .sftp_exists("observer", &format!("{}/changed", net.remote))
        .unwrap());
}

#[test]
#[ignore = "requires explicit isolated OrbStack sshd fixture"]
fn orbstack_blackhole_cancel_is_bounded_and_other_upload_is_unaffected() {
    let net = Network::new();
    net.proxy.freeze.store(1, Ordering::SeqCst);
    let (result, worker) = net.upload("cancel", false);
    let deadline = Instant::now() + Duration::from_secs(5);
    while net.proxy.connections.load(Ordering::SeqCst) == 0 {
        assert!(Instant::now() < deadline);
        std::thread::sleep(Duration::from_millis(5));
    }
    let (other, other_worker) = net.upload("healthy", false);
    let started = Instant::now();
    net.fixture.manager.cancel_transfer("cancel");
    let error = result
        .recv_timeout(Duration::from_secs(8))
        .unwrap()
        .unwrap_err();
    worker.join().unwrap();
    assert!(started.elapsed() < Duration::from_secs(7));
    assert_eq!(error.code, "sftp:cancel_timed_out");
    other
        .recv_timeout(Duration::from_secs(20))
        .unwrap()
        .unwrap();
    other_worker.join().unwrap();
    net.compare("healthy");
    assert!(net.fixture.manager.transfers.lock().is_empty());
}

#[test]
#[ignore = "requires explicit isolated OrbStack sshd fixture"]
fn orbstack_blackhole_times_out_without_replay_and_explicit_retry_succeeds() {
    let net = Network::new();
    net.proxy.freeze.store(1, Ordering::SeqCst);
    let started = Instant::now();
    let (result, worker) = net.upload("timeout", false);
    let error = result
        .recv_timeout(Duration::from_secs(35))
        .unwrap()
        .unwrap_err();
    worker.join().unwrap();
    assert!(started.elapsed() < Duration::from_secs(33));
    assert!(matches!(
        error.code.as_str(),
        "ssh:timed_out" | "io:timed_out"
    ));
    assert_eq!(net.proxy.connections.load(Ordering::SeqCst), 1);
    net.proxy.freeze.store(0, Ordering::SeqCst);
    let (result, worker) = net.upload("retry", false);
    result
        .recv_timeout(Duration::from_secs(20))
        .unwrap()
        .unwrap();
    worker.join().unwrap();
    net.compare("retry");
    assert!(net.fixture.manager.transfers.lock().is_empty());
}

#[test]
#[ignore = "requires explicit isolated OrbStack sshd fixture"]
fn orbstack_direct_and_archive_directory_uploads_preserve_content() {
    let net = Network::new();
    let source = net.fixture.root.join("directory");
    fs::create_dir_all(source.join("empty")).unwrap();
    fs::write(source.join("file"), b"directory upload\0bytes").unwrap();
    for (name, mode) in [
        ("direct", DirectoryTransferMode::Direct),
        ("archive", DirectoryTransferMode::Archive),
    ] {
        net.fixture
            .manager
            .sftp_upload_dir(
                "session",
                source.to_str().unwrap(),
                super::upload::UploadDirectoryTarget {
                    parent: &net.remote,
                    name,
                },
                mode,
                None,
                Some(name),
            )
            .unwrap();
        for (download_name, download_mode) in [
            ("direct", DirectoryTransferMode::Direct),
            ("archive", DirectoryTransferMode::Archive),
        ] {
            let target = net.fixture.root.join(format!("{name}-{download_name}"));
            net.fixture
                .manager
                .sftp_download_dir(
                    "observer",
                    &format!("{}/{name}", net.remote),
                    target.to_str().unwrap(),
                    download_mode,
                    None,
                    None,
                )
                .unwrap();
            assert_eq!(
                fs::read(target.join("file")).unwrap(),
                b"directory upload\0bytes"
            );
            assert!(target.join("empty").is_dir());
        }
    }
}

#[test]
#[ignore = "requires explicit isolated OrbStack sshd fixture"]
fn orbstack_blackholed_file_io_obeys_pause_and_cancel_deadlines() {
    for pause in [false, true] {
        let net = Network::new();
        let (result, worker) = net.upload_fault("blocked", false, true);
        let deadline = Instant::now() + Duration::from_secs(10);
        while net.proxy.freeze.load(Ordering::SeqCst) != 1 {
            assert!(Instant::now() < deadline, "file IO did not start");
            std::thread::sleep(Duration::from_millis(5));
        }
        let start = Instant::now();
        let expected = if pause {
            let error = net
                .fixture
                .manager
                .pause_transfer_confirmed("blocked")
                .unwrap_err();
            assert_eq!(error.code, "sftp:pause_timed_out");
            "sftp:pause_timed_out"
        } else {
            net.fixture.manager.cancel_transfer("blocked");
            "sftp:cancel_timed_out"
        };
        let error = result
            .recv_timeout(Duration::from_secs(8))
            .unwrap()
            .unwrap_err();
        worker.join().unwrap();
        assert_eq!(error.code, expected);
        assert!(start.elapsed() < Duration::from_secs(7));
        assert!(net.fixture.manager.transfers.lock().is_empty());
        assert!(!net
            .fixture
            .manager
            .sftp_exists("observer", &format!("{}/blocked", net.remote))
            .unwrap());
        assert_eq!(net.proxy.connections.load(Ordering::SeqCst), 1);
    }
}

#[test]
#[ignore = "requires explicit isolated OrbStack sshd fixture"]
fn orbstack_replaced_remote_prefix_is_rejected_before_resuming() {
    let net = Network::new();
    let (result, worker) = net.upload("replaced", true);
    net.wait_paused("replaced");
    let entries = net
        .fixture
        .manager
        .sftp_list("observer", &net.remote)
        .unwrap();
    let temporary = entries.iter().find(|entry| entry.size > 0).unwrap();
    // Same length, different bytes: metadata alone cannot validate this resume.
    net.fixture
        .manager
        .exec(
            "observer",
            &format!(
                "printf x | dd of='{}' bs=1 count=1 conv=notrunc 2>/dev/null",
                temporary.path
            ),
        )
        .unwrap();
    net.fixture.manager.resume_transfer("replaced").unwrap();
    let error = result
        .recv_timeout(Duration::from_secs(10))
        .unwrap()
        .unwrap_err();
    worker.join().unwrap();
    assert_eq!(error.code, "sftp:source_changed");
    assert!(!net
        .fixture
        .manager
        .sftp_exists("observer", &format!("{}/replaced", net.remote))
        .unwrap());
}

#[test]
#[ignore = "requires explicit isolated OrbStack sshd fixture"]
fn orbstack_shell_disconnect_interrupts_handshake_and_running_shell() {
    for during_handshake in [true, false] {
        let net = Network::new();
        if during_handshake {
            net.proxy.freeze.store(1, Ordering::SeqCst);
        }
        let manager = net.fixture.manager.clone();
        let worker =
            std::thread::spawn(move || manager.open_shell(Arc::new(|_| {}), "session", 80, 24));
        let deadline = Instant::now() + Duration::from_secs(10);
        loop {
            let ready = if during_handshake {
                net.proxy.connections.load(Ordering::SeqCst) > 0
            } else {
                worker.is_finished()
            };
            if ready {
                break;
            }
            assert!(Instant::now() < deadline);
            std::thread::sleep(Duration::from_millis(5));
        }
        if !during_handshake {
            net.proxy.freeze.store(1, Ordering::SeqCst);
        }
        let start = Instant::now();
        net.fixture.manager.disconnect("session");
        assert!(start.elapsed() < Duration::from_secs(7));
        let result = worker.join().unwrap();
        assert_eq!(result.is_err(), during_handshake);
        assert!(net.fixture.manager.shells.lock().is_empty());
        assert_eq!(net.proxy.connections.load(Ordering::SeqCst), 1);
    }
}
