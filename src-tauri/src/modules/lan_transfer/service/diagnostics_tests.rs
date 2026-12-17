use super::*;
use crate::core::diagnostics::{DiagnosticDetail, DiagnosticStatus, Diagnostics};
use crate::modules::lan_transfer::service::LanAppearance;
use crate::modules::lan_transfer::LanSharedDir;
use crate::storage::Storage;
use parking_lot::Mutex;
use std::collections::{HashMap, HashSet};
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::AtomicU64;
use std::sync::Arc;

fn test_context(root: &std::path::Path, security_mode: &str, code: Option<&str>) -> ServerContext {
    let storage = Storage::new(root.join("db")).unwrap();
    ServerContext {
        device_name: "lan-test".into(),
        download_dir: root.join("uploads").to_string_lossy().into(),
        shares: Arc::new(Mutex::new(vec![])),
        shares_version: Arc::new(AtomicU64::new(0)),
        appearance: Arc::new(Mutex::new(LanAppearance::default())),
        security_mode: security_mode.into(),
        default_permission: "readWrite".into(),
        max_concurrent_transfers: 2,
        trusted_ips: vec![],
        confirmation_code: code.map(str::to_owned),
        authorized_tokens: Arc::new(Mutex::new(HashMap::new())),
        blocked_sessions: Arc::new(Mutex::new(HashSet::new())),
        pending_auth: Arc::new(Mutex::new(HashMap::new())),
        devices: Arc::new(Mutex::new(HashMap::new())),
        tasks: Default::default(),
        active_transfers: Arc::new(Mutex::new(0)),
        auth_attempts: Arc::new(Mutex::new(HashMap::new())),
        db_path: storage.db_path().into(),
        diagnostics: Arc::new(Diagnostics::default()),
    }
}

fn send_http(context: &ServerContext, peer_ip: &str, request: &[u8]) -> String {
    let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
    let mut client = TcpStream::connect(listener.local_addr().unwrap()).unwrap();
    let (server_stream, _) = listener.accept().unwrap();
    let peer = peer_ip.to_string();
    std::thread::scope(|scope| {
        scope.spawn(move || {
            let mut stream = server_stream;
            let req = super::super::http_request::read_from_stream(&mut stream);
            match req {
                Ok(Some(req)) => {
                    let first_line = req.head.lines().next().unwrap_or_default();
                    let recorder =
                        classify_action(first_line, &peer, &req.head, context).and_then(|action| {
                            begin_request(
                                &context.diagnostics,
                                action,
                                &peer,
                                &req.head,
                                context.confirmation_code.as_deref(),
                            )
                        });
                    run_with_recorder(recorder, || {
                        if !super::super::access_routes::handle(
                            &mut stream,
                            &req.head,
                            first_line,
                            &peer,
                            context,
                        ) && first_line.starts_with("GET /download?")
                        {
                            let shares = context.shares.lock().clone();
                            super::super::download_handlers::handle_download(
                                &mut stream,
                                super::super::download_handlers::DownloadContext {
                                    request: &req.head,
                                    first_line,
                                    peer_ip: &peer,
                                    shares: &shares,
                                    security_mode: &context.security_mode,
                                    default_permission: &context.default_permission,
                                    trusted_ips: &context.trusted_ips,
                                    authorized_tokens: &context.authorized_tokens,
                                    devices: &context.devices,
                                    tasks: &context.tasks,
                                    active_transfers: &context.active_transfers,
                                    max_concurrent_transfers: context.max_concurrent_transfers,
                                    db_path: &context.db_path,
                                },
                            );
                        }
                    });
                }
                Ok(None) => {}
                Err(error) => {
                    let mut recorder = context.diagnostics.begin("lan", "request", &peer);
                    if let Some(log) = recorder.as_mut() {
                        log.transport_error(&error);
                    }
                    run_with_recorder(recorder, || {
                        record_error(&error);
                        let _ = super::super::http_error::write_error(&mut stream, &error);
                    });
                }
            }
        });
        client.write_all(request).unwrap();
        let mut response = String::new();
        let _ = client.read_to_string(&mut response);
        response
    })
}

#[test]
fn authorize_logs_http_and_redacts_code_and_cookie() {
    let root = std::env::temp_dir().join(format!("mftp-lan-diag-auth-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&root).unwrap();
    let context = test_context(&root, "code", Some("849201"));

    let response = send_http(
        &context,
        "192.168.1.20",
        b"POST /api/authorize?code=849201 HTTP/1.1\r\nHost: 127.0.0.1\r\nX-Mftp-Request: 1\r\n\r\n",
    );
    assert!(response.starts_with("HTTP/1.1 200 OK"));
    let token = response
        .lines()
        .find_map(|line| {
            line.strip_prefix("Set-Cookie: mftp_token=")
                .and_then(|rest| rest.split(';').next())
        })
        .unwrap()
        .to_string();

    let snapshot = context.diagnostics.snapshot(0);
    let ops = snapshot.operations.unwrap();
    assert_eq!(ops.len(), 1);
    let op = &ops[0];
    assert_eq!(op.source, "lan");
    assert_eq!(op.action, "authorize");
    assert_eq!(op.target, "192.168.1.20");
    assert_eq!(op.status, DiagnosticStatus::Passed);
    let serialized = serde_json::to_string(op).unwrap();
    assert!(!serialized.contains("849201"));
    assert!(!serialized.contains(&token));
    assert!(op.details.iter().any(
        |detail| matches!(detail, DiagnosticDetail::HttpRequest { method, .. } if method == "POST")
    ));
    assert!(op
        .details
        .iter()
        .any(|detail| matches!(detail, DiagnosticDetail::HttpResponse { status: 200, .. })));

    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn download_omits_file_bytes_and_skips_polling_routes() {
    let root = std::env::temp_dir().join(format!("mftp-lan-diag-dl-{}", uuid::Uuid::new_v4()));
    let share_dir = root.join("share");
    std::fs::create_dir_all(&share_dir).unwrap();
    std::fs::write(share_dir.join("secret.txt"), b"SENSITIVE_FILE_PAYLOAD_999").unwrap();
    let context = test_context(&root, "open", None);
    context.shares.lock().push(LanSharedDir {
        id: "s1".into(),
        name: "share".into(),
        path: share_dir.to_string_lossy().into(),
        created_at: 0,
    });

    assert!(classify_action("GET /api/status HTTP/1.1", "192.168.1.20", "", &context).is_none());
    assert!(classify_action("GET /browser.js HTTP/1.1", "192.168.1.20", "", &context).is_none());

    let response = send_http(
        &context,
        "192.168.1.20",
        b"GET /download?share=s1&path=secret.txt HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n",
    );
    assert!(response.contains("SENSITIVE_FILE_PAYLOAD_999"));

    let ops = context.diagnostics.snapshot(0).operations.unwrap();
    assert_eq!(ops.len(), 1);
    let op = &ops[0];
    assert_eq!(op.action, "download");
    assert_eq!(op.status, DiagnosticStatus::Passed);
    assert!(op.correlation_id.is_some());
    let serialized = serde_json::to_string(op).unwrap();
    assert!(!serialized.contains("SENSITIVE_FILE_PAYLOAD_999"));
    assert!(serialized.contains("file payload not captured"));

    let _ = std::fs::remove_dir_all(&root);
}
