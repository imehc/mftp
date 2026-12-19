use std::sync::atomic::AtomicBool;
use std::time::Instant;

use serde_json::json;

use super::tests::{query, Fixture};
use super::AgentSessionService;
use std::sync::atomic::Ordering;

#[test]
fn restart_skips_unchanged_and_hidden_entries_and_reconciles_changes() {
    let f = samples(2, 2);
    let hidden = f.write(
        ".codex/sessions/hidden.jsonl",
        &[json!({"type":"session_meta","payload":{"id":"hidden"}})],
    );
    let cancel = AtomicBool::new(false);
    let open = || AgentSessionService::new(f.0.clone()).with_cache(Some(f.0.join("cache")));
    let first = open();
    let snapshot = first.snapshot(false, &cancel).unwrap();
    assert_eq!(snapshot.total, 2);
    assert_eq!(first.parsed.load(Ordering::Relaxed), 3);
    assert!(f.0.join("cache/agent-sessions.sqlite3").exists());
    let second = open();
    let next = second.snapshot(false, &cancel).unwrap();
    assert_eq!(next.total, 2);
    assert_eq!(second.parsed.load(Ordering::Relaxed), 0);
    assert_eq!(
        second
            .storage(&next.generation, &cancel)
            .unwrap()
            .items
            .len(),
        3
    );
    std::fs::remove_file(hidden).unwrap();
    f.write(".codex/sessions/0.jsonl", &[json!({"type":"response_item","payload":{"type":"message","role":"user","content":"changed"}})]);
    let third = open();
    let changed = third.snapshot(false, &cancel).unwrap();
    assert_eq!(third.parsed.load(Ordering::Relaxed), 1);
    assert_eq!(
        third
            .storage(&changed.generation, &cancel)
            .unwrap()
            .items
            .len(),
        2
    );
    assert_eq!(
        third
            .query(query(&changed, "changed"), &cancel)
            .unwrap()
            .items
            .len(),
        1
    );
}

#[test]
fn damaged_cache_is_rebuilt_and_clearing_only_removes_derived_data() {
    let f = samples(1, 2);
    let db = f.0.join("agent-sessions.sqlite3");
    std::fs::write(&db, "invalid cache").unwrap();
    let service =
        std::sync::Arc::new(AgentSessionService::new(f.0.clone()).with_cache(Some(f.0.clone())));
    let cancel = AtomicBool::new(false);
    let first = service.snapshot(false, &cancel).unwrap();
    assert_eq!(first.total, 1);
    assert!(db.metadata().unwrap().len() > 100);
    assert_eq!(service.cache_bytes().unwrap(), db.metadata().unwrap().len());
    let guard = service.begin("busy".into()).unwrap();
    assert!(service.clear_cache().is_err());
    drop(guard);
    service.clear_cache().unwrap();
    assert!(!db.exists());
    assert_eq!(service.cache_bytes().unwrap(), 0);
    assert!(service.check_generation(&first.generation).is_err());
    assert_eq!(service.snapshot(false, &cancel).unwrap().total, 1);
    assert_eq!(service.parsed.load(Ordering::Relaxed), 2);
}

#[test]
fn legacy_encrypted_cache_rows_are_rebuilt_transparently_without_keychain() {
    let f = samples(1, 2);
    let cache_dir = f.0.join("cache");
    std::fs::create_dir_all(&cache_dir).unwrap();
    let db_path = cache_dir.join("agent-sessions.sqlite3");
    {
        let conn = rusqlite::Connection::open(&db_path).unwrap();
        conn.execute_batch(
            "CREATE TABLE summaries (key TEXT PRIMARY KEY, sealed TEXT NOT NULL) WITHOUT ROWID;
             INSERT INTO summaries VALUES ('codex:legacy', 'enc:v1:dW5yZWFkYWJsZQ==');",
        )
        .unwrap();
    }
    let cancel = AtomicBool::new(false);
    let first = AgentSessionService::new(f.0.clone()).with_cache(Some(cache_dir.clone()));
    assert_eq!(first.snapshot(false, &cancel).unwrap().total, 1);
    assert_eq!(first.parsed.load(Ordering::Relaxed), 1);

    // Subsequent scan hits the rebuilt plain JSON cache with zero re-parsing.
    let second = AgentSessionService::new(f.0.clone()).with_cache(Some(cache_dir));
    assert_eq!(second.snapshot(false, &cancel).unwrap().total, 1);
    assert_eq!(second.parsed.load(Ordering::Relaxed), 0);
}

fn samples(files: usize, messages: usize) -> Fixture {
    let fixture = Fixture::new();
    let records: Vec<_> = (0..messages)
        .map(|i| json!({"type":"response_item","payload":{"type":"message","role":"user","content":format!("sample {i} {}", "text ".repeat(50))}}))
        .collect();
    for n in 0..files {
        fixture.write(&format!(".codex/sessions/{n}.jsonl"), &records);
    }
    fixture
}

#[test]
#[ignore = "release performance comparison using isolated synthetic files"]
fn synthetic_session_timings() {
    let fixture = samples(500, 200);
    let cancel = AtomicBool::new(false);
    for n in [1, 2, 4] {
        for trial in 0..3 {
            let open = || {
                let mut s = AgentSessionService::new(fixture.0.clone())
                    .with_cache(Some(fixture.0.join(format!("cache-{n}-{trial}"))));
                s.workers = n;
                s
            };
            for warm in [false, true] {
                let service = open();
                let started = Instant::now();
                let mut first = None;
                let snapshot = service
                    .scan(false, &cancel, |p| {
                        if let Some(snap) = p.preview {
                            assert!(!service
                                .query(query(&snap, ""), &cancel)
                                .unwrap()
                                .items
                                .is_empty());
                            first = Some(started.elapsed());
                        }
                    })
                    .unwrap();
                assert_eq!(snapshot.total, 500);
                let all = started.elapsed();
                let search = Instant::now();
                let result = service.query(query(&snapshot, "sample"), &cancel).unwrap();
                assert_eq!(result.items.len(), 100);
                eprintln!(
                    "workers={n} warm={warm} full={all:?} first={first:?} search={:?} parsed={}",
                    search.elapsed(),
                    service.parsed.load(Ordering::Relaxed)
                );
            }
        }
    }
}

#[test]
fn preview_is_readable_before_scan_finishes_and_cancellation_rolls_back() {
    let f = samples(35, 2);
    let service = AgentSessionService::new(f.0.clone());
    let cancel = AtomicBool::new(false);
    let result = service.scan(false, &cancel, |p| {
        if let Some(snapshot) = p.preview {
            assert!(p.processed < 35);
            assert!(!snapshot.complete);
            let page = service.query(query(&snapshot, ""), &cancel).unwrap();
            let detail = service
                .detail(&snapshot.generation, &page.items[0].key, 0, 5, &cancel)
                .unwrap();
            assert_eq!(detail.messages.len(), 2);
            cancel.store(true, Ordering::Release);
        }
    });
    assert!(result.is_err());
    assert!(service.index.lock().snapshot.is_none());
}

#[test]
fn search_cursor_skips_misses_and_never_rechecks_previous_candidates() {
    let f = samples(4, 2);
    let service = AgentSessionService::new(f.0.clone());
    let cancel = AtomicBool::new(false);
    let snapshot = service.snapshot(false, &cancel).unwrap();
    let page = service.query(query(&snapshot, ""), &cancel).unwrap();
    std::fs::remove_file(&page.items[0].path).unwrap();
    let mut q = query(&snapshot, "sample 1");
    q.limit = 1;
    let first = service.query(q.clone(), &cancel).unwrap();
    assert_eq!(first.next_offset, Some(2));
    std::fs::remove_file(&page.items[1].path).unwrap();
    q.offset = first.next_offset.unwrap();
    let second = service.query(q, &cancel).unwrap();
    assert!(second.issues.is_empty());
    assert_eq!(second.items[0].key, page.items[2].key);
}

#[test]
fn shared_catalog_is_reused_until_database_changes() {
    let f = Fixture::new();
    let path = f.0.join(".local/share/opencode/opencode.db");
    std::fs::create_dir_all(path.parent().unwrap()).unwrap();
    let db = rusqlite::Connection::open(path).unwrap();
    db.execute_batch("CREATE TABLE session_v2(id TEXT PRIMARY KEY,title TEXT,directory TEXT,model TEXT,time_created INTEGER,time_updated INTEGER,time_archived INTEGER);
        CREATE TABLE session_message(id TEXT,session_id TEXT,type TEXT,seq INTEGER,data TEXT,time_created INTEGER);
        INSERT INTO session_v2 VALUES('native-id','Old title','/fixture',NULL,1790000000000,1790000000000,NULL);
        INSERT INTO session_message VALUES('m','native-id','user',1,'{\"text\":\"A question\"}',1790000000000);").unwrap();
    let open = || AgentSessionService::new(f.0.clone()).with_cache(Some(f.0.join("cache")));
    let cancel = AtomicBool::new(false);
    let first = open().snapshot(false, &cancel).unwrap();
    assert_eq!(first.total, 1, "{:?}", first.issues);
    let warm = open();
    assert_eq!(warm.snapshot(false, &cancel).unwrap().total, 1);
    assert_eq!(warm.parsed.load(Ordering::Relaxed), 0);
    db.execute_batch("UPDATE session_v2 SET title='Updated title';")
        .unwrap();
    let service = open();
    let next = service.snapshot(false, &cancel).unwrap();
    assert_eq!(service.parsed.load(Ordering::Relaxed), 1);
    assert_eq!(
        service.query(query(&next, ""), &cancel).unwrap().items[0].title,
        "Updated title"
    );
}
