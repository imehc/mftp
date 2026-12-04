//! Opt-in fault injection uses the same disposable loopback SSH fixture as SFTP.
use super::super::transfer_network_tests::Network;
use super::bridge::TEST_HELPER_EXECUTABLE;
use super::real_test_support::app_binary;
use crate::modules::ssh::RsyncDirection;
use std::fs;
use std::sync::{atomic::Ordering, mpsc};
use std::time::{Duration, Instant};

fn setup() -> (Network, String, String) {
    TEST_HELPER_EXECUTABLE.get_or_init(app_binary);
    let net = Network::new();
    let source = net.fixture.root.join("source");
    fs::create_dir(&source).unwrap();
    let mut state = 7u64;
    let bytes: Vec<_> = (0..16 * 1024 * 1024)
        .map(|_| {
            state = state
                .wrapping_mul(6_364_136_223_846_793_005)
                .wrapping_add(1);
            (state >> 33) as u8
        })
        .collect();
    fs::write(source.join("payload.bin"), bytes).unwrap();
    let remote = format!("{}/target", net.remote);
    (net, source.to_string_lossy().into_owned(), remote)
}

#[test]
#[ignore = "requires explicit isolated OrbStack sshd fixture and built app helper"]
fn orbstack_rsync_blackhole_times_out_and_explicit_retry_matches_both_directions() {
    let (net, source, remote) = setup();
    let manager = &net.fixture.manager;
    for direction in [RsyncDirection::Upload, RsyncDirection::Download] {
        let local = match direction {
            RsyncDirection::Upload => source.clone(),
            RsyncDirection::Download => {
                let path = net.fixture.root.join("download");
                fs::create_dir(&path).unwrap();
                path.to_string_lossy().into_owned()
            }
        };
        let preview = manager
            .rsync_preview("session", direction, &local, &remote, false)
            .unwrap();
        net.proxy.upload_chunk.store(1024, Ordering::SeqCst);
        net.proxy.download_chunk.store(1024, Ordering::SeqCst);
        net.proxy.bytes.store(0, Ordering::SeqCst);
        let (result_tx, result_rx) = mpsc::channel();
        let worker_manager = manager.clone();
        let (worker_local, worker_remote) = (local.clone(), remote.clone());
        let worker = std::thread::spawn(move || {
            result_tx
                .send(worker_manager.rsync_transfer(
                    "session",
                    &preview.token,
                    direction,
                    &worker_local,
                    &worker_remote,
                    false,
                    None,
                    Some("rsync-fault"),
                ))
                .unwrap();
        });
        let started = Instant::now();
        while net.proxy.bytes.load(Ordering::SeqCst) < 256 * 1024 {
            assert!(
                !worker.is_finished(),
                "rsync ended before transferring bytes: {:?}",
                result_rx.try_recv()
            );
            assert!(
                started.elapsed() < Duration::from_secs(20),
                "rsync did not start transferring"
            );
            std::thread::sleep(Duration::from_millis(10));
        }
        net.proxy.freeze.store(
            net.proxy.connections.load(Ordering::SeqCst),
            Ordering::SeqCst,
        );
        let result = result_rx.recv_timeout(Duration::from_secs(36));
        // Always release our injected fault and reap the worker, even if the
        // regression is present. A failed test must not leave helper processes.
        if result.is_err() {
            manager.cancel_transfer("rsync-fault");
        }
        net.proxy.freeze.store(0, Ordering::SeqCst);
        net.proxy.upload_chunk.store(32 * 1024, Ordering::SeqCst);
        net.proxy.download_chunk.store(32 * 1024, Ordering::SeqCst);
        worker.join().unwrap();
        let error = result
            .expect("rsync remained alive after the network deadline")
            .unwrap_err();
        assert!(
            matches!(
                error.code.as_str(),
                "rsync:bridge_timeout" | "ssh:timed_out"
            ),
            "{error:?}"
        );
        assert!(manager.transfers.lock().is_empty());

        let fresh = manager
            .rsync_preview("session", direction, &local, &remote, false)
            .unwrap();
        manager
            .rsync_transfer(
                "session",
                &fresh.token,
                direction,
                &local,
                &remote,
                false,
                None,
                Some("rsync-retry"),
            )
            .unwrap();
        let verify = net.fixture.root.join("verified.bin");
        manager
            .sftp_download(
                "observer",
                &format!("{remote}/payload.bin"),
                verify.to_str().unwrap(),
                None,
                None,
            )
            .unwrap();
        assert_eq!(
            fs::read(&verify).unwrap(),
            fs::read(format!("{source}/payload.bin")).unwrap()
        );
        if direction == RsyncDirection::Download {
            assert_eq!(
                fs::read(format!("{local}/payload.bin")).unwrap(),
                fs::read(&verify).unwrap()
            );
        }
    }
}

#[test]
#[ignore = "requires explicit isolated OrbStack sshd fixture and built app helper"]
fn orbstack_rsync_cancel_during_setup_is_bounded() {
    let (net, source, remote) = setup();
    let manager = &net.fixture.manager;
    let preview = manager
        .rsync_preview("session", RsyncDirection::Upload, &source, &remote, false)
        .unwrap();
    let expected_connection = net.proxy.connections.load(Ordering::SeqCst) + 1;
    net.proxy
        .freeze
        .store(expected_connection, Ordering::SeqCst);
    let worker_manager = manager.clone();
    let (tx, rx) = mpsc::channel();
    let worker = std::thread::spawn(move || {
        tx.send(worker_manager.rsync_transfer(
            "session",
            &preview.token,
            RsyncDirection::Upload,
            &source,
            &remote,
            false,
            None,
            Some("rsync-cancel-setup"),
        ))
        .unwrap();
    });
    std::thread::sleep(Duration::from_millis(150));
    if net.proxy.connections.load(Ordering::SeqCst) >= expected_connection {
        net.proxy
            .freeze
            .store(expected_connection, Ordering::SeqCst);
    }
    let start = Instant::now();
    manager.cancel_transfer("rsync-cancel-setup");
    let result = rx.recv_timeout(Duration::from_secs(7));
    net.proxy.freeze.store(0, Ordering::SeqCst);
    worker.join().unwrap();
    let error = result
        .expect("rsync cancellation waited on remote setup")
        .unwrap_err();
    assert!(
        matches!(
            error.code.as_str(),
            "sftp:cancel_timed_out" | "sftp:transfer_cancelled"
        ),
        "{error:?}"
    );
    assert!(start.elapsed() < Duration::from_secs(8));
    assert!(manager.transfers.lock().is_empty());
}

#[test]
#[ignore = "requires explicit isolated OrbStack sshd fixture and built app helper"]
fn orbstack_rsync_running_cancel_stops_worker_and_preserves_existing_target() {
    let (net, source, remote) = setup();
    let manager = &net.fixture.manager;
    manager.sftp_mkdir("observer", &remote).unwrap();
    manager
        .exec("observer", &format!("printf keep > '{remote}/keep.txt'"))
        .unwrap();
    let preview = manager
        .rsync_preview("session", RsyncDirection::Upload, &source, &remote, false)
        .unwrap();
    net.proxy.bytes.store(0, Ordering::SeqCst);
    net.proxy.upload_chunk.store(1024, Ordering::SeqCst);
    let worker_manager = manager.clone();
    let worker_remote = remote.clone();
    let (tx, rx) = mpsc::channel();
    let worker = std::thread::spawn(move || {
        tx.send(worker_manager.rsync_transfer(
            "session",
            &preview.token,
            RsyncDirection::Upload,
            &source,
            &worker_remote,
            false,
            None,
            Some("rsync-running-cancel"),
        ))
        .unwrap();
    });
    let start = Instant::now();
    while net.proxy.bytes.load(Ordering::SeqCst) < 256 * 1024 {
        assert!(start.elapsed() < Duration::from_secs(15));
        std::thread::sleep(Duration::from_millis(10));
    }
    assert_eq!(
        manager
            .pause_transfer("rsync-running-cancel")
            .unwrap_err()
            .code,
        "sftp:transfer_not_pausable"
    );
    net.proxy.freeze.store(
        net.proxy.connections.load(Ordering::SeqCst),
        Ordering::SeqCst,
    );
    let stopped = Instant::now();
    manager.cancel_transfer("rsync-running-cancel");
    let result = rx.recv_timeout(Duration::from_secs(7));
    net.proxy.freeze.store(0, Ordering::SeqCst);
    worker.join().unwrap();
    assert_eq!(result.unwrap().unwrap_err().code, "sftp:transfer_cancelled");
    assert!(stopped.elapsed() < Duration::from_secs(8));
    assert!(manager.transfers.lock().is_empty());
    assert!(manager
        .sftp_exists("observer", &format!("{remote}/keep.txt"))
        .unwrap());
    assert!(!manager
        .sftp_exists("observer", &format!("{remote}/payload.bin"))
        .unwrap());
}
