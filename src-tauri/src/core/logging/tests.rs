use super::{LogService, Payload};
use crate::{core::diagnostics::Diagnostics, models::ActivityLog, storage::now_ms};
use std::{fs, io::Write, path::PathBuf};

fn temp_root(label: &str) -> PathBuf {
    let root = std::env::temp_dir().join(format!("mftp-logging-{label}-{}", uuid::Uuid::new_v4()));
    fs::create_dir_all(&root).unwrap();
    root
}

fn record(id: &str) -> ActivityLog {
    ActivityLog {
        id: id.into(),
        created_at: now_ms(),
        source: "test".into(),
        ip: "127.0.0.1".into(),
        request_type: "probe".into(),
        result: "success".into(),
        detail: Some("done".into()),
        operation_id: None,
        error: None,
    }
}

#[test]
fn operation_is_written_and_read_after_flush() {
    let root = temp_root("append");
    let logs = LogService::open(root.clone());
    logs.operation(record("history-1"));
    logs.flush().unwrap();

    let page = logs.page(None, 100).unwrap();
    assert_eq!(page.entries.len(), 1);
    assert_eq!(page.entries[0].summary.as_ref().unwrap().id, "history-1");
    assert!(page.health.error.is_none());

    fs::remove_dir_all(root).unwrap();
}

#[test]
fn diagnostic_delta_rebuilds_operation_detail() {
    let root = temp_root("detail");
    let logs = LogService::open(root.clone());
    let diagnostics = Diagnostics::with_log_service(None, Some(logs.clone()));
    let mut recorder = diagnostics
        .begin("http", "get", "https://example.test")
        .unwrap();
    recorder.add_secret("secret-value");
    recorder.http_request(
        "GET",
        "https://example.test?token=secret-value",
        vec![("Authorization".into(), b"secret-value".to_vec())],
        b"request",
    );
    recorder.finish(None);
    let id = recorder.id().to_owned();
    drop(recorder);
    logs.flush().unwrap();

    let page = logs.page(None, 100).unwrap();
    let operation = page
        .entries
        .iter()
        .find_map(|entry| entry.operation.clone())
        .unwrap();
    assert_eq!(operation.id, id);
    assert!(operation.details.is_empty());
    let detail = logs.detail(&id).unwrap().unwrap();
    assert_eq!(detail.details.len(), 1);
    let json = serde_json::to_string(&detail).unwrap();
    assert!(!json.contains("secret-value"));
    assert!(json.contains("[REDACTED]"));

    fs::remove_dir_all(root).unwrap();
}

#[test]
fn runtime_events_keep_action_and_result_in_the_summary_projection() {
    let root = temp_root("runtime");
    let logs = LogService::open(root.clone());
    logs.runtime_event(
        "game_room",
        "peer_receive",
        "success",
        "instance_id=room payload={\"move\":1}".into(),
        None,
    );
    logs.flush().unwrap();

    let page = logs.page(None, 100).unwrap();
    let summary = page.entries[0].summary.as_ref().unwrap();
    assert_eq!(summary.source, "runtime");
    assert_eq!(summary.ip, "game_room");
    assert_eq!(summary.request_type, "peer_receive");
    assert_eq!(summary.result, "success");
    assert_eq!(
        summary.detail.as_deref(),
        Some("instance_id=room payload={\"move\":1}")
    );

    fs::remove_dir_all(root).unwrap();
}

#[test]
fn malformed_lines_are_reported_without_hiding_valid_entries() {
    let root = temp_root("malformed");
    let logs = LogService::open(root.clone());
    logs.operation(record("history-2"));
    logs.flush().unwrap();
    let file = super::reader::files(&root)
        .unwrap()
        .into_iter()
        .next()
        .unwrap();
    let mut handle = fs::OpenOptions::new()
        .append(true)
        .open(root.join(file.id))
        .unwrap();
    handle.write_all(b"not-json\n").unwrap();
    handle.flush().unwrap();

    let page = logs.page(None, 100).unwrap();
    assert_eq!(page.entries.len(), 1);
    assert!(page.health.malformed >= 1);

    fs::remove_dir_all(root).unwrap();
}

#[test]
fn clearing_files_invalidates_previous_cursor() {
    let root = temp_root("cursor");
    let logs = LogService::open(root.clone());
    logs.operation(record("history-3"));
    logs.operation(record("history-4"));
    logs.flush().unwrap();
    let first = logs.page(None, 1).unwrap();
    let cursor = first.next.unwrap();
    logs.clear(None).unwrap();
    let error = logs.page(Some(&cursor), 1).unwrap_err();
    assert_eq!(error.code, "logs:cursor");

    fs::remove_dir_all(root).unwrap();
}

#[test]
fn legacy_import_is_idempotent() {
    let root = temp_root("migration");
    let logs = LogService::open(root.clone());
    let rows = vec![record("legacy-1"), record("legacy-2")];
    logs.import_legacy(&rows).unwrap();
    logs.import_legacy(&rows).unwrap();
    logs.flush().unwrap();
    let page = logs.page(None, 100).unwrap();
    let ids: Vec<_> = page
        .entries
        .iter()
        .filter_map(|entry| entry.summary.as_ref().map(|row| row.id.as_str()))
        .collect();
    assert_eq!(ids, vec!["legacy-2", "legacy-1"]);

    fs::remove_dir_all(root).unwrap();
}

#[test]
fn page_with_progress_reports_processed_and_total_files() {
    let root = temp_root("progress");
    let run_id = uuid::Uuid::new_v4();
    for segment in 0..3u32 {
        let path = root.join(format!("mftp-2026-12-16-{run_id}-{segment:06}.jsonl"));
        let mut out = fs::File::create(&path).unwrap();
        let event = super::model::Event {
            schema_version: 1,
            event_id: format!("e-{segment}"),
            run_id: run_id.to_string(),
            sequence: format!("{segment}"),
            timestamp: 1_700_000_000_000 + i64::from(segment),
            generation: 0,
            payload: Payload::Operation {
                record: record(&format!("history-progress-{segment}")),
            },
        };
        serde_json::to_writer(&mut out, &event).unwrap();
        writeln!(out).unwrap();
    }
    let logs = LogService::open(root.clone());
    let mut events = Vec::new();
    let page = logs
        .page_with_progress(None, 100, |progress| events.push(progress))
        .unwrap();
    assert_eq!(page.entries.len(), 3);
    assert!(!events.is_empty());
    let last = events.last().unwrap();
    assert_eq!(last.processed_files, last.total_files);
    assert!(last.total_files >= 3);

    fs::remove_dir_all(root).unwrap();
}

#[test]
fn payload_keeps_protocol_variant_private_to_the_reader() {
    let _ = Payload::Gap { discarded: 1 };
}

#[test]
fn non_ascii_filenames_in_log_dir_are_ignored_without_panicking() {
    let root = temp_root("utf8-name");
    let logs = LogService::open(root.clone());
    // Length > 37 bytes where `prefix.len() - 36` lands inside a multi-byte UTF-8 char.
    fs::write(
        root.join("mftp-日志测试文件名日志测试文件名日志-000001.jsonl"),
        b"ignored\n",
    )
    .unwrap();
    logs.operation(record("after-utf8"));
    let page = logs.page(None, 50).unwrap();
    assert_eq!(page.entries.len(), 1);
    assert_eq!(page.entries[0].summary.as_ref().unwrap().id, "after-utf8");
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn cached_projection_handles_exact_hits_incremental_appends_and_clears() {
    let root = temp_root("cache");
    let logs = LogService::open(root.clone());
    logs.operation(record("first"));
    let page1 = logs.page(None, 50).unwrap();
    assert_eq!(page1.entries.len(), 1);

    // Exact cache hit with no new writes returns identical snapshot.
    let page1_cached = logs.page(None, 50).unwrap();
    assert_eq!(page1_cached.entries.len(), 1);
    assert_eq!(
        page1_cached.entries[0].summary.as_ref().unwrap().id,
        "first"
    );

    // Tail append updates the projection incrementally without losing earlier entries.
    logs.operation(record("second"));
    let page2 = logs.page(None, 50).unwrap();
    assert_eq!(page2.entries.len(), 2);

    // Clear invalidates cached projection.
    logs.clear(None).unwrap();
    let page3 = logs.page(None, 50).unwrap();
    assert!(page3.entries.is_empty());

    fs::remove_dir_all(root).unwrap();
}

#[test]
#[ignore = "explicit isolated timing baseline measurement"]
fn benchmark_projection_page_and_detail_baseline() {
    use super::model::Event;
    let root = temp_root("bench");
    let run_id = uuid::Uuid::new_v4();
    let payload_body = "x".repeat(1200);
    let mut target_id = String::new();
    for segment in 0..10u32 {
        let path = root.join(format!("mftp-2026-12-16-{run_id}-{segment:06}.jsonl"));
        let mut out = fs::File::create(&path).unwrap();
        for i in 0..1500u32 {
            let op_id = format!("op-{segment}-{i}");
            if segment == 9 && i == 1499 {
                target_id = op_id.clone();
            }
            let event = Event {
                schema_version: 1,
                event_id: format!("e-{segment}-{i}"),
                run_id: run_id.to_string(),
                sequence: format!("{segment}-{i}"),
                timestamp: 1_700_000_000_000 + i64::from(segment * 1500 + i),
                generation: 0,
                payload: Payload::Operation {
                    record: ActivityLog {
                        id: format!("rec-{segment}-{i}"),
                        created_at: 1_700_000_000_000 + i64::from(segment * 1500 + i),
                        source: "http".into(),
                        ip: "127.0.0.1".into(),
                        request_type: "get".into(),
                        result: "success".into(),
                        detail: Some(payload_body.clone()),
                        operation_id: Some(op_id),
                        error: None,
                    },
                },
            };
            serde_json::to_writer(&mut out, &event).unwrap();
            writeln!(out).unwrap();
        }
    }
    let logs = LogService::open(root.clone());
    let t0 = std::time::Instant::now();
    let page = logs.page(None, 500).unwrap();
    let page_ms = t0.elapsed().as_millis();

    let t1 = std::time::Instant::now();
    let _ = logs.detail(&target_id).unwrap();
    let detail_ms = t1.elapsed().as_millis();

    let usage_mb = logs.usage().unwrap() as f64 / (1024.0 * 1024.0);
    println!(
        "LOGGING_BASELINE files=10 size={usage_mb:.2}MiB entries={} malformed={} page_ms={page_ms} detail_ms={detail_ms}",
        page.entries.len(),
        page.health.malformed
    );
    fs::remove_dir_all(root).unwrap();
}
