use super::*;
use crate::modules::lan_transfer::service::tests::Fixture;
use crate::storage::Storage;
use std::io::{Read, Write};
use std::net::Shutdown;

struct Harness {
    context: ServerContext,
    storage: Storage,
    fixture: Fixture,
}

struct CloseOnDrop(TcpStream);

impl Drop for CloseOnDrop {
    fn drop(&mut self) {
        // Scoped threads are joined after this guard, including assertion failures.
        let _ = self.0.shutdown(Shutdown::Both);
    }
}

impl Harness {
    fn new() -> Self {
        let fixture = Fixture::new();
        let storage = Storage::new(fixture.root.join("db")).unwrap();
        let context = ServerContext {
            device_name: "test".into(),
            download_dir: fixture.root.join("uploads").to_string_lossy().into(),
            shares: Arc::new(Mutex::new(vec![])),
            shares_version: Arc::new(AtomicU64::new(0)),
            appearance: Arc::new(Mutex::new(LanAppearance::default())),
            security_mode: "open".into(),
            default_permission: "readWrite".into(),
            max_concurrent_transfers: 2,
            trusted_ips: vec![],
            confirmation_code: None,
            authorized_tokens: Arc::new(Mutex::new(HashMap::new())),
            blocked_sessions: Arc::new(Mutex::new(HashSet::new())),
            pending_auth: Arc::new(Mutex::new(HashMap::new())),
            devices: Arc::new(Mutex::new(HashMap::new())),
            tasks: Arc::default(),
            active_transfers: Arc::new(Mutex::new(0)),
            auth_attempts: Arc::new(Mutex::new(HashMap::new())),
            db_path: storage.db_path().into(),
            diagnostics: Arc::new(crate::core::diagnostics::Diagnostics::default()),
        };
        Self {
            context,
            storage,
            fixture,
        }
    }

    fn exchange(&self, parts: &[&[u8]]) -> String {
        let active_before = *self.context.active_transfers.lock();
        let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let mut client = TcpStream::connect(listener.local_addr().unwrap()).unwrap();
        let (mut server, _) = listener.accept().unwrap();
        let mut output = String::new();
        thread::scope(|scope| {
            let _close = CloseOnDrop(client.try_clone().unwrap());
            scope.spawn(|| {
                handle_connection(&mut server, "127.0.0.1".into(), &self.context);
                let _ = server.shutdown(Shutdown::Write);
            });
            for (index, part) in parts.iter().enumerate() {
                client.write_all(part).unwrap();
                if index + 1 < parts.len() {
                    client
                        .set_read_timeout(Some(Duration::from_millis(30)))
                        .unwrap();
                    let error = client.read(&mut [0]).unwrap_err();
                    assert!(matches!(
                        error.kind(),
                        std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut
                    ));
                }
            }
            client.shutdown(Shutdown::Write).unwrap();
            client
                .set_read_timeout(Some(Duration::from_secs(3)))
                .unwrap();
            client.read_to_string(&mut output).unwrap();
        });
        assert_eq!(*self.context.active_transfers.lock(), active_before);
        output
    }
}

#[test]
fn split_headers_and_body_complete_before_upload_response() {
    let harness = Harness::new();
    let response = harness.exchange(&[
        b"POST /api/upload?name=file&conflict=resume HTTP/1.1\r\nX-Mftp-Request: 1\r\nContent-Len",
        b"gth: 6\r\nContent-Range: bytes 0-5/6\r\n\r\nab",
        b"cdef",
    ]);
    assert!(response.starts_with("HTTP/1.1 200"));
    assert_eq!(
        std::fs::read(harness.fixture.root.join("uploads/file")).unwrap(),
        b"abcdef"
    );
    assert!(harness
        .context
        .tasks
        .lock()
        .rows
        .values()
        .all(|task| task.status == "success" && task.transferred == 6));
}

#[test]
fn full_cookie_headers_authorize_without_accepting_body_cookie_spoofing() {
    let mut harness = Harness::new();
    harness.context.security_mode = "confirm".into();
    harness.context.authorized_tokens.lock().insert(
        "test-token".into(),
        AuthorizedSession {
            last_seen: std::time::Instant::now(),
            permission: "uploadOnly".into(),
        },
    );
    let response = harness.exchange(&[
        b"POST /api/upload?name=file HTTP/1.1\r\nX-Mftp-Request: 1\r\nContent-Length: 1\r\n\r\nx\r\nCookie: mftp_token=test-token\r\n",
    ]);
    assert!(response.starts_with("HTTP/1.1 403"));
    assert!(harness.context.tasks.lock().rows.is_empty());
    assert!(!harness.fixture.root.join("uploads/file").exists());
    let response = harness.exchange(&[
        b"POST /api/upload?name=file HTTP/1.1\r\nX-Mftp-Request: 1\r\nContent-Length: 1\r\nCook",
        b"ie: mftp_token=test-token\r\n\r\nx",
    ]);
    assert!(response.starts_with("HTTP/1.1 200"));
    assert_eq!(
        std::fs::read(harness.fixture.root.join("uploads/file")).unwrap(),
        b"x"
    );
}

#[test]
fn ambiguous_framing_and_short_bodies_have_one_error_response() {
    let harness = Harness::new();
    for request in [
        "POST /api/upload?name=file HTTP/1.1\r\nX-Mftp-Request: 1\r\nContent-Length: 1\r\nContent-Length: 2\r\n\r\nx",
        "POST /api/upload?name=file HTTP/1.1\r\nX-Mftp-Request: 1\r\nContent-Length: 1\r\nTransfer-Encoding: chunked\r\n\r\nx",
        "POST /api/upload?name=file HTTP/1.1\r\nX-Mftp-Request: 1\r\nContent-Length: 1\r\nExpect: 100-continue\r\n\r\n",
        "POST /api/upload?name=file HTTP/1.1\r\nX-Mftp-Request: 1\r\nContent-Length: 1\r\n\r\nextra",
    ] {
        let response = harness.exchange(&[request.as_bytes()]);
        assert!(response.starts_with("HTTP/1.1 400"));
        assert_eq!(response.matches("HTTP/1.1").count(), 1);
        assert!(harness.context.tasks.lock().rows.is_empty());
        assert!(!harness.fixture.root.join("uploads/file").exists());
    }
    let response = harness.exchange(&[
        b"POST /api/upload?name=file HTTP/1.1\r\nX-Mftp-Request: 1\r\nContent-Length: 6\r\n\r\nabc",
    ]);
    assert!(response.starts_with("HTTP/1.1 400"));
    assert_eq!(response.matches("HTTP/1.1").count(), 1);
    assert_eq!(
        std::fs::read(harness.fixture.root.join("uploads/file")).unwrap(),
        b"abc"
    );
    assert!(harness
        .context
        .tasks
        .lock()
        .rows
        .values()
        .all(|task| task.status == "failed"));
    let logs = harness
        .storage
        .list_activity_logs(20, Some("lan"), None)
        .unwrap();
    assert!(logs.iter().all(|log| log.result == "failed"));
}

#[test]
fn metadata_errors_are_not_successful_empty_queries() {
    let harness = Harness::new();
    std::fs::create_dir_all(&harness.context.download_dir).unwrap();
    std::fs::write(harness.fixture.root.join("uploads/parent"), b"keep").unwrap();
    for endpoint in ["upload-exists", "upload-offset"] {
        let response = harness.exchange(&[format!(
            "GET /api/{endpoint}?name=parent%2Fchild&size=3 HTTP/1.1\r\n\r\n"
        )
        .as_bytes()]);
        assert!(response.starts_with("HTTP/1.1 400"));
    }
}

#[test]
fn segmented_range_is_applied_before_download_starts() {
    let harness = Harness::new();
    std::fs::write(harness.fixture.root.join("sample"), b"0123456789").unwrap();
    harness.context.shares.lock().push(LanSharedDir {
        id: "share".into(),
        name: "test".into(),
        path: harness.fixture.root.to_string_lossy().into(),
        created_at: 0,
    });
    let response = harness.exchange(&[
        b"GET /download?share=share&path=sample HTTP/1.1\r\nRan",
        b"ge: bytes=-3\r\n\r\n",
    ]);
    assert!(response.starts_with("HTTP/1.1 206"));
    assert!(response.contains("Content-Range: bytes 7-9/10\r\n"));
    assert!(response.ends_with("\r\n\r\n789"));
}

#[test]
fn cancelling_a_backpressured_download_finishes_its_worker_without_stopping_other_clients() {
    let harness = Harness::new();
    let file = std::fs::File::create(harness.fixture.root.join("large")).unwrap();
    // A sparse file exceeds TCP buffering without allocating a large fixture in memory.
    let total = 256 * 1024 * 1024;
    file.set_len(total).unwrap();
    drop(file);
    harness.context.shares.lock().push(LanSharedDir {
        id: "share".into(),
        name: "test".into(),
        path: harness.fixture.root.to_string_lossy().into(),
        created_at: 0,
    });
    let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
    let mut client = TcpStream::connect(listener.local_addr().unwrap()).unwrap();
    let (mut server, _) = listener.accept().unwrap();
    let (done, finished) = std::sync::mpsc::channel();
    thread::scope(|scope| {
        let _close = CloseOnDrop(client.try_clone().unwrap());
        scope.spawn(|| {
            handle_connection(&mut server, "127.0.0.1".into(), &harness.context);
            let _ = server.shutdown(Shutdown::Write);
            done.send(()).unwrap();
        });
        client
            .write_all(b"GET /download?share=share&path=large HTTP/1.1\r\n\r\n")
            .unwrap();
        let deadline = std::time::Instant::now() + Duration::from_secs(3);
        let id = loop {
            let task = harness
                .context
                .tasks
                .lock()
                .rows
                .values()
                .find(|task| task.direction == "download" && task.transferred > 0)
                .cloned();
            if let Some(task) = task {
                break task.id;
            }
            if std::time::Instant::now() >= deadline {
                let _ = client.shutdown(Shutdown::Both);
                panic!("download did not start");
            }
            thread::sleep(Duration::from_millis(5));
        };
        // The peer intentionally never drains the response. Allow the socket's
        // send window to fill, then prove another connection can still complete.
        assert!(finished.recv_timeout(Duration::from_millis(100)).is_err());
        let other = harness
            .exchange(&[b"POST /api/upload?name=other HTTP/1.1\r\nX-Mftp-Request: 1\r\nContent-Length: 1\r\n\r\nx"]);
        assert!(other.starts_with("HTTP/1.1 200"));
        super::super::tasks::cancel_task(&harness.context.tasks, &id);
        let completion = finished.recv_timeout(Duration::from_secs(2));
        if completion.is_err() {
            let _ = client.shutdown(Shutdown::Both);
        }
        completion.unwrap();
        let task = harness.context.tasks.lock().rows[&id].clone();
        assert_eq!(task.status, "canceled");
        assert_eq!(
            task.error,
            Some(crate::error::AppError::custom(
                crate::error::CustomErrorCode::LanTransferCancelled
            ))
        );
        assert!(task.transferred > 0 && task.transferred < total);
    });
    assert_eq!(*harness.context.active_transfers.lock(), 0);
    let logs = harness
        .storage
        .list_activity_logs(20, Some("lan"), None)
        .unwrap();
    let downloads: Vec<_> = logs
        .iter()
        .filter(|log| log.request_type == "download")
        .collect();
    assert!(!downloads.is_empty());
    assert!(downloads.iter().all(|log| log.result == "canceled"));
    assert_eq!(
        std::fs::read(harness.fixture.root.join("uploads/other")).unwrap(),
        b"x"
    );
}

#[test]
fn upload_conflicts_return_409_without_rewriting_the_existing_file() {
    let harness = Harness::new();
    std::fs::create_dir_all(&harness.context.download_dir).unwrap();
    let path = harness.fixture.root.join("uploads/file");
    std::fs::write(&path, b"original").unwrap();
    let response = harness.exchange(&[
        b"POST /api/upload?name=file&conflict=resume HTTP/1.1\r\nX-Mftp-Request: 1\r\nContent-Length: 1\r\n\r\nx",
    ]);
    assert!(response.starts_with("HTTP/1.1 409"));
    assert!(harness.context.tasks.lock().rows.is_empty());
    assert_eq!(std::fs::read(&path).unwrap(), b"original");

    let file = std::fs::OpenOptions::new().write(true).open(&path).unwrap();
    fs2::FileExt::try_lock_exclusive(&file).unwrap();
    let response = harness.exchange(&[
        b"POST /api/upload?name=file&conflict=overwrite HTTP/1.1\r\nX-Mftp-Request: 1\r\nContent-Length: 1\r\n\r\nx",
    ]);
    assert!(response.starts_with("HTTP/1.1 409"));
    assert!(harness.context.tasks.lock().rows.is_empty());
    assert_eq!(std::fs::read(path).unwrap(), b"original");
}

#[test]
fn browse_and_download_pre_errors_use_mapped_status_not_ok_200() {
    let harness = Harness::new();
    std::fs::create_dir_all(harness.fixture.root.join("share")).unwrap();
    std::fs::write(harness.fixture.root.join("share/file.txt"), b"content").unwrap();
    harness.context.shares.lock().push(LanSharedDir {
        id: "share".into(),
        name: "share".into(),
        path: harness.fixture.root.join("share").to_string_lossy().into(),
        created_at: 0,
    });

    // Unknown share is a 400 JSON error, not a 200 with an inline message.
    let response = harness.exchange(&[b"GET /api/browse?share=nope&path= HTTP/1.1\r\n\r\n"]);
    assert!(response.starts_with("HTTP/1.1 400"), "{response}");
    assert!(response.contains("application/json"));
    assert!(response.contains("\"error\""));

    // Traversal past the share root is refused with a mapped status.
    let response =
        harness.exchange(&[b"GET /api/browse?share=share&path=../../etc HTTP/1.1\r\n\r\n"]);
    assert!(response.starts_with("HTTP/1.1 400"), "{response}");

    // Downloading a missing path surfaces the OS not-found as 404, not 200.
    let response = harness.exchange(&[b"GET /download?share=share&path=missing HTTP/1.1\r\n\r\n"]);
    assert!(response.starts_with("HTTP/1.1 404"), "{response}");
    assert!(harness.context.tasks.lock().rows.is_empty());

    // A valid download still succeeds.
    let response = harness.exchange(&[b"GET /download?share=share&path=file.txt HTTP/1.1\r\n\r\n"]);
    assert!(response.starts_with("HTTP/1.1 200"), "{response}");
    assert!(response.ends_with("content"));
}

#[test]
fn hot_reloading_shares_is_visible_without_restarting() {
    let harness = Harness::new();
    let dir = harness.fixture.root.join("hot");
    std::fs::create_dir_all(&dir).unwrap();

    let empty = harness.exchange(&[b"GET /api/shares HTTP/1.1\r\n\r\n"]);
    assert!(empty.ends_with("\r\n\r\n[]"), "{empty}");

    harness.context.shares.lock().push(LanSharedDir {
        id: "hot-1".into(),
        name: "HotShare".into(),
        path: dir.to_string_lossy().into(),
        created_at: 0,
    });
    let added = harness.exchange(&[b"GET /api/shares HTTP/1.1\r\n\r\n"]);
    assert!(added.contains("\"HotShare\""), "{added}");

    harness.context.shares.lock().clear();
    let cleared = harness.exchange(&[b"GET /api/shares HTTP/1.1\r\n\r\n"]);
    assert!(cleared.ends_with("\r\n\r\n[]"), "{cleared}");
}

#[test]
fn status_exposes_shares_version_and_live_appearance() {
    let harness = Harness::new();
    harness.context.shares_version.store(4, Ordering::SeqCst);
    {
        let mut appearance = harness.context.appearance.lock();
        appearance.theme = "nordic".into();
        appearance.mode = "dark".into();
        appearance.version = 7;
    }

    let status = harness.exchange(&[b"GET /api/status HTTP/1.1\r\n\r\n"]);
    assert!(status.contains("\"sharesVersion\":4"), "{status}");
    assert!(status.contains("\"theme\":\"nordic\""), "{status}");
    assert!(status.contains("\"colorMode\":\"dark\""), "{status}");
    assert!(status.contains("\"appearanceVersion\":7"), "{status}");
}

#[test]
fn tasks_endpoint_returns_only_peer_downloads() {
    let harness = Harness::new();
    let now = crate::modules::lan_transfer::service::now_ms();
    crate::modules::lan_transfer::service::tasks::upsert_task(
        &harness.context.tasks,
        crate::modules::lan_transfer::LanTransferTask {
            id: "mine".into(),
            direction: "download".into(),
            file_name: "movie.mp4".into(),
            ip: "127.0.0.1".into(),
            status: "running".into(),
            transferred: 50,
            total: 100,
            started_at: now,
            updated_at: now,
            error: None,
        },
    );
    crate::modules::lan_transfer::service::tasks::upsert_task(
        &harness.context.tasks,
        crate::modules::lan_transfer::LanTransferTask {
            id: "other-peer".into(),
            direction: "download".into(),
            file_name: "secret.zip".into(),
            ip: "192.168.1.99".into(),
            status: "running".into(),
            transferred: 10,
            total: 100,
            started_at: now,
            updated_at: now,
            error: None,
        },
    );

    let response = harness.exchange(&[b"GET /api/tasks HTTP/1.1\r\n\r\n"]);
    assert!(response.contains("\"movie.mp4\""), "{response}");
    assert!(!response.contains("\"secret.zip\""), "{response}");
}

#[test]
fn removing_a_share_cancels_active_downloads_for_that_share_only() {
    let fixture = Fixture::new();
    let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
    let client_a = TcpStream::connect(listener.local_addr().unwrap()).unwrap();
    let (server_a, _) = listener.accept().unwrap();
    let client_b = TcpStream::connect(listener.local_addr().unwrap()).unwrap();
    let (server_b, _) = listener.accept().unwrap();

    let tasks: SharedTasks = Arc::default();
    let _guard_a = crate::modules::lan_transfer::service::tasks::start_task_with_share(
        &tasks,
        crate::modules::lan_transfer::LanTransferTask {
            id: "task-a".into(),
            direction: "download".into(),
            file_name: "a.bin".into(),
            ip: "127.0.0.1".into(),
            status: "running".into(),
            transferred: 0,
            total: 100,
            started_at: 1,
            updated_at: 1,
            error: None,
        },
        Some(server_a),
        Some("share-a".into()),
    );
    let _guard_b = crate::modules::lan_transfer::service::tasks::start_task_with_share(
        &tasks,
        crate::modules::lan_transfer::LanTransferTask {
            id: "task-b".into(),
            direction: "download".into(),
            file_name: "b.bin".into(),
            ip: "127.0.0.1".into(),
            status: "running".into(),
            transferred: 0,
            total: 100,
            started_at: 1,
            updated_at: 1,
            error: None,
        },
        Some(server_b),
        Some("share-b".into()),
    );

    crate::modules::lan_transfer::service::tasks::cancel_tasks_for_share(&tasks, "share-a");
    let rows = &tasks.lock().rows;
    assert_eq!(rows["task-a"].status, "canceled");
    assert_eq!(rows["task-b"].status, "running");
    drop((client_a, client_b, fixture));
}

#[test]
fn rejects_dns_rebinding_host_and_cross_origin_or_missing_csrf_post() {
    let harness = Harness::new();
    // DNS rebinding Host header is rejected on both GET and POST.
    let bad_host =
        harness.exchange(&[b"GET /api/shares HTTP/1.1\r\nHost: attacker.example:8080\r\n\r\n"]);
    assert!(bad_host.starts_with("HTTP/1.1 403"), "{bad_host}");

    // Cross-origin Origin header is rejected even with valid Host.
    let bad_origin = harness.exchange(&[
        b"GET /api/shares HTTP/1.1\r\nHost: 127.0.0.1:8080\r\nOrigin: https://evil.example\r\n\r\n",
    ]);
    assert!(bad_origin.starts_with("HTTP/1.1 403"), "{bad_origin}");

    // Cross-site Sec-Fetch-Site is rejected on API endpoints.
    let bad_fetch = harness.exchange(&[
        b"GET /api/shares HTTP/1.1\r\nHost: 127.0.0.1:8080\r\nSec-Fetch-Site: cross-site\r\n\r\n",
    ]);
    assert!(bad_fetch.starts_with("HTTP/1.1 403"), "{bad_fetch}");

    // Mutating POST without custom X-Mftp-Request header is rejected (blocks simple-request CSRF).
    let no_csrf = harness.exchange(&[
        b"POST /api/upload?name=csrf.txt HTTP/1.1\r\nHost: 127.0.0.1:8080\r\nContent-Length: 3\r\n\r\nabc",
    ]);
    assert!(no_csrf.starts_with("HTTP/1.1 403"), "{no_csrf}");
    assert!(!harness.fixture.root.join("uploads/csrf.txt").exists());
}

#[test]
fn access_decision_binds_peer_ip_consumes_token_once_and_sets_httponly_cookie() {
    let mut harness = Harness::new();
    harness.context.security_mode = "confirm".into();
    let id = super::super::auth::create_or_touch_auth_request(
        &harness.context.pending_auth,
        "127.0.0.1",
        "Browser",
        "browser",
    );
    assert!(super::super::auth::resolve_auth_request(
        &harness.context.pending_auth,
        &harness.context.authorized_tokens,
        &id,
        true,
        "readWrite",
    ));

    // A different LAN IP cannot steal the approved decision.
    let (other_body, other_token) =
        super::super::auth::auth_decision_json(&harness.context.pending_auth, &id, "192.168.1.99");
    assert_eq!(other_body, r#"{"status":"expired"}"#);
    assert!(other_token.is_none());

    // The requesting peer receives HttpOnly Set-Cookie once.
    let first = harness.exchange(&[format!(
        "GET /api/access-decision?id={id} HTTP/1.1\r\nHost: 127.0.0.1:8080\r\n\r\n"
    )
    .as_bytes()]);
    assert!(first.starts_with("HTTP/1.1 200 OK"), "{first}");
    assert!(first.contains("HttpOnly; SameSite=Lax"), "{first}");

    // Polling again after issuance no longer mints another cookie.
    let second = harness.exchange(&[format!(
        "GET /api/access-decision?id={id} HTTP/1.1\r\nHost: 127.0.0.1:8080\r\n\r\n"
    )
    .as_bytes()]);
    assert!(!second.contains("Set-Cookie:"), "{second}");
    assert!(second.contains(r#""status":"expired""#), "{second}");
}
