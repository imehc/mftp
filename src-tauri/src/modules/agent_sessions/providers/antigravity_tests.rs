use std::fs;
use std::path::PathBuf;
use std::sync::atomic::AtomicBool;

use base64::{engine::general_purpose::STANDARD, Engine};
use rusqlite::Connection;

use super::protobuf::Message;
use super::tests::{query, Fixture};
use super::{model::*, AgentSessionService};
use crate::error::CustomErrorCode;

const PNG: &str =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

fn varint(mut n: u64) -> Vec<u8> {
    let mut bytes = vec![];
    while n >= 128 {
        bytes.push((n as u8) | 128);
        n >>= 7;
    }
    bytes.push(n as u8);
    bytes
}

fn field(tag: u64, data: impl AsRef<[u8]>) -> Vec<u8> {
    let data = data.as_ref();
    [
        varint(tag * 8 + 2),
        varint(data.len() as u64),
        data.to_vec(),
    ]
    .concat()
}

fn directory(f: &Fixture) -> PathBuf {
    let root = f.0.join(".gemini/antigravity-cli/conversations");
    fs::create_dir_all(&root).unwrap();
    root
}

fn catalog(f: &Fixture) -> PathBuf {
    let path = directory(f).with_file_name("conversation_summaries.db");
    Connection::open(&path).unwrap().execute_batch("
        CREATE TABLE conversation_summaries(conversation_id TEXT,title TEXT,preview TEXT,workspace_uris TEXT,parent_conversation_id TEXT,last_modified_time TEXT);
        INSERT INTO conversation_summaries VALUES ('locked','Locked title','preview','[\"file:///repo\"]','','2026-12-01T02:03:04Z');
        CREATE TABLE conversations_fts(conversation_id TEXT,chunk_index INTEGER,title TEXT,archived INTEGER);
        INSERT INTO conversations_fts VALUES ('main',0,'wrong',0),('main',-1,'Indexed',1);
        CREATE TABLE conversation_parents(conversation_id TEXT,parent_id TEXT);
        INSERT INTO conversation_parents VALUES ('child','main');
    ").unwrap();
    path
}

fn database(f: &Fixture) -> PathBuf {
    let path = directory(f).join("main.db");
    let db = Connection::open(&path).unwrap();
    db.execute_batch("
        CREATE TABLE trajectory_meta(trajectory_id TEXT,cascade_id TEXT);
        INSERT INTO trajectory_meta VALUES('trajectory','main');
        CREATE TABLE trajectory_metadata_blob(id TEXT,data BLOB);
        CREATE TABLE steps(idx INTEGER PRIMARY KEY,step_type INTEGER,metadata BLOB,error_details BLOB,step_payload BLOB);
        CREATE TABLE gen_metadata(idx INTEGER PRIMARY KEY,data BLOB);
    ").unwrap();
    db.execute(
        "INSERT INTO gen_metadata VALUES(0,?1)",
        [field(1, field(19, "backup-model"))],
    )
    .unwrap();
    db.execute(
        "INSERT INTO trajectory_metadata_blob VALUES('main',?1)",
        [field(1, field(1, "file:///project%20A"))],
    )
    .unwrap();
    let user = field(
        19,
        [
            field(3, field(1, "hello")),
            field(5, [field(1, PNG), field(2, "image/png")].concat()),
        ]
        .concat(),
    );
    let answer = field(
        20,
        [
            field(1, "original"),
            field(3, "thinking"),
            field(8, "modified"),
            field(7, field(2, "lookup")),
        ]
        .concat(),
    );
    db.execute("INSERT INTO steps(idx,step_payload) VALUES(2,?1)", [answer])
        .unwrap();
    db.execute("INSERT INTO steps(idx,step_payload) VALUES(1,?1)", [user])
        .unwrap();
    db.execute(
        "INSERT INTO steps(idx,step_payload) VALUES(3,?1)",
        [field(
            28,
            [field(23, "echo"), field(21, field(1, "unique output"))].concat(),
        )],
    )
    .unwrap();
    db.execute(
        "INSERT INTO steps(idx,metadata,error_details) VALUES(4,?1,?2)",
        [field(30, "new tool"), field(2, "diagnostic")],
    )
    .unwrap();
    path
}

#[test]
fn independent_database_search_paging_and_catalog_refresh() {
    let f = Fixture::new();
    let path = database(&f);
    let root = directory(&f);
    fs::create_dir_all(root.join("backups")).unwrap();
    fs::copy(&path, root.join("backups/other.sqlite")).unwrap();
    let service = AgentSessionService::new(f.0.clone());
    let cancel = AtomicBool::new(false);
    let snap = service.snapshot(true, &cancel).unwrap();
    assert!(snap.complete, "{:?}", snap.issues);
    assert_eq!(snap.total, 1);
    let page = service
        .query(query(&snap, "unique output"), &cancel)
        .unwrap();
    let item = &page.items[0];
    assert_eq!(item.agent, SessionAgent::Antigravity);
    assert_eq!(item.title, "hello");
    assert_eq!(item.cwd, "/project A");
    assert_eq!(item.model.as_deref(), Some("backup-model"));
    assert_eq!(item.message_count, 2);
    assert_eq!(item.match_index, Some(4));
    let first = service
        .detail(&snap.generation, &item.key, 0, 3, &cancel)
        .unwrap();
    assert_eq!(first.next_offset, Some(3));
    assert_eq!(first.messages[1].role, SessionRole::Thinking);
    assert_eq!(first.messages[2].text, "modified");
    let tail = service
        .detail(&snap.generation, &item.key, 3, 20, &cancel)
        .unwrap();
    assert_eq!(tail.messages[0].role, SessionRole::Tool);
    assert_eq!(tail.messages[2].text, "new tool");
    assert_eq!(tail.messages[3].text, "diagnostic");
    assert_eq!(
        service
            .image(&snap.generation, &item.key, 0, 0, &cancel)
            .unwrap()
            .mime,
        "image/png"
    );
    let summaries = catalog(&f);
    let refreshed = service.snapshot(true, &cancel).unwrap();
    let mut archived = query(&refreshed, "Indexed");
    archived.archived = Some(true);
    assert_eq!(service.query(archived, &cancel).unwrap().total, 1);
    Connection::open(summaries)
        .unwrap()
        .execute("UPDATE conversations_fts SET archived=0", [])
        .unwrap();
    assert_eq!(
        service
            .detail(&refreshed.generation, &item.key, 0, 5, &cancel)
            .unwrap_err()
            .code,
        CustomErrorCode::AgentSessionChanged.as_str()
    );
}

#[test]
fn raw_trajectory_and_child_filtering() {
    let f = Fixture::new();
    let root = directory(&f);
    let time = field(1, [vec![8], varint(1_800_000_000)].concat());
    let media = [
        field(1, "image/png"),
        field(3, STANDARD.decode(PNG).unwrap()),
    ]
    .concat();
    let trajectory = [
        field(1, "raw"),
        field(7, field(7, "file:///workspace")),
        field(
            2,
            [
                field(5, time),
                field(19, [field(1, "query"), field(9, media)].concat()),
            ]
            .concat(),
        ),
        field(
            2,
            [
                field(5, field(24, field(8, "actual-model"))),
                field(20, field(1, "answer")),
            ]
            .concat(),
        ),
    ]
    .concat();
    fs::write(root.join("raw.pb"), &trajectory).unwrap();
    fs::write(root.join("child.pb"), &trajectory).unwrap();
    fs::write(
        root.join("nested.pb"),
        [trajectory, field(7, field(5, "raw"))].concat(),
    )
    .unwrap();
    catalog(&f);
    let service = AgentSessionService::new(f.0.clone());
    let cancel = AtomicBool::new(false);
    let snap = service.snapshot(true, &cancel).unwrap();
    assert!(snap.complete, "{:?}", snap.issues);
    assert_eq!(snap.total, 1);
    let page = service.query(query(&snap, "answer"), &cancel).unwrap();
    let summary = &page.items[0];
    assert_eq!(summary.model.as_deref(), Some("actual-model"));
    assert_eq!(summary.created_at, Some(1_800_000_000_000.));
    assert_eq!(summary.cwd, "/workspace");
    assert_eq!(
        service
            .image(&snap.generation, &summary.key, 0, 0, &cancel)
            .unwrap()
            .data_base64,
        PNG
    );
}

#[test]
fn unreadable_pb_needs_a_matching_summary_and_has_no_synthetic_messages() {
    let f = Fixture::new();
    let root = directory(&f);
    let shared = catalog(&f);
    let owned = database(&f);
    fs::write(root.join("locked.pb"), [255u8; 16]).unwrap();
    let service = AgentSessionService::new(f.0.clone());
    let cancel = AtomicBool::new(false);
    let snap = service.snapshot(true, &cancel).unwrap();
    assert!(snap.complete);
    let page = service
        .query(query(&snap, "Locked title"), &cancel)
        .unwrap();
    let item = &page.items[0];
    assert_eq!(
        item.content_availability,
        SessionContentAvailability::Encrypted
    );
    assert_eq!(item.cwd, "/repo");
    assert_eq!(item.preview, "preview");
    assert_eq!(
        service
            .detail(&snap.generation, &item.key, 0, 4, &cancel)
            .unwrap()
            .total,
        0
    );
    let storage = service.storage(&snap.generation, &cancel).unwrap();
    assert_eq!(
        storage
            .items
            .iter()
            .find(|r| r.key == item.key)
            .unwrap()
            .bytes,
        Some(16.)
    );
    let total = storage
        .sources
        .iter()
        .find(|s| s.agent == SessionAgent::Antigravity)
        .unwrap();
    assert_eq!(
        total.bytes,
        (owned.metadata().unwrap().len() + shared.metadata().unwrap().len() + 16) as f64
    );
    fs::write(root.join("broken.pb"), [255u8; 16]).unwrap();
    let snap = service.snapshot(true, &cancel).unwrap();
    assert!(!snap.complete);
    assert_eq!(
        snap.issues[0].error.code,
        CustomErrorCode::AgentSessionFormat.as_str()
    );
}

#[test]
fn cc_switch_profiles_do_not_share_catalogs_or_follow_directory_links() {
    let home = Fixture::new();
    let base = home.0.join(".cc-switch/agy");
    for profile in ["a", "b"] {
        let source = Fixture::new();
        database(&source);
        if profile == "a" {
            catalog(&source);
        }
        let dest = base.join(profile);
        fs::create_dir_all(&dest).unwrap();
        fs::rename(
            source.0.join(".gemini/antigravity-cli"),
            dest.join("antigravity-cli"),
        )
        .unwrap();
    }
    let outside = Fixture::new();
    database(&outside);
    std::os::unix::fs::symlink(outside.0.join(".gemini"), base.join("linked")).unwrap();
    fs::create_dir_all(base.join("other")).unwrap();
    std::os::unix::fs::symlink(
        outside.0.join(".gemini/antigravity-cli"),
        base.join("other/antigravity-cli"),
    )
    .unwrap();
    let service = AgentSessionService::new(home.0.clone());
    let cancel = AtomicBool::new(false);
    let snap = service.snapshot(true, &cancel).unwrap();
    assert!(snap.complete);
    let agy: Vec<_> = snap
        .sources
        .iter()
        .filter(|s| s.agent == SessionAgent::Antigravity)
        .collect();
    assert_eq!(agy.len(), 1);
    assert!(agy[0].available);
    assert_eq!(agy[0].count, 2);
    assert_eq!(agy[0].root.lines().count(), 2);
    let mut input = query(&snap, "");
    input.agent = Some(SessionAgent::Antigravity);
    let page = service.query(input, &cancel).unwrap();
    assert_eq!(page.total, 2);
    assert_ne!(page.items[0].key, page.items[1].key);
    assert_eq!(
        page.items
            .iter()
            .filter(|s| s.archived && s.title == "Indexed")
            .count(),
        1
    );
    assert_eq!(
        page.items
            .iter()
            .filter(|s| !s.archived && s.title == "hello")
            .count(),
        1
    );
}

#[test]
#[ignore = "explicit, read-only CC Switch agy acceptance"]
fn local_cc_switch_trajectories() {
    use super::{
        antigravity::Catalog,
        discovery::{cc_switch_roots, Candidate},
        reader::{self, Reader},
    };
    use std::{path::Path, sync::Arc, time::Instant};
    let home = std::env::var_os("MFTP_CC_HOME").unwrap();
    let cancel = AtomicBool::new(false);
    let started = Instant::now();
    let mut issues = Vec::new();
    let roots = cc_switch_roots(Path::new(&home), &cancel, &started, &mut issues).unwrap();
    assert!(issues.is_empty() && !roots.is_empty());
    let mut visible = 0;
    let mut errors = 0;
    let mut files = 0;
    for root in roots {
        let catalog = Catalog::load(&root, &cancel).unwrap().map(Arc::new);
        for entry in fs::read_dir(root).unwrap() {
            let entry = entry.unwrap();
            let path = entry.path();
            if !entry.file_type().unwrap().is_file()
                || !matches!(
                    path.extension().and_then(|e| e.to_str()),
                    Some("db" | "sqlite" | "pb")
                )
            {
                continue;
            }
            let candidate = Candidate {
                agent: SessionAgent::Antigravity,
                path,
                id: None,
                archived: false,
                codebuddy: None,
                antigravity: catalog.clone(),
            };
            files += 1;
            let result = reader::fingerprint(&candidate, &cancel).and_then(|(version, _)| {
                Reader::default().visit(&candidate, &version, &cancel, |_, _| Ok(()))
            });
            match result {
                Ok(t)
                    if t.total > 0
                        || t.content_availability == SessionContentAvailability::Encrypted =>
                {
                    visible += 1
                }
                Ok(_) => {}
                Err(e) => {
                    errors += 1;
                    eprintln!("read error: {}", e.code);
                }
            }
        }
    }
    eprintln!(
        "files={files}, visible={visible}, errors={errors}, elapsed={:?}",
        started.elapsed()
    );
    assert!(visible > 0 && errors == 0);
}

#[test]
#[ignore = "explicit, read-only CC Switch acceptance through the full session index"]
fn local_cc_switch_full_index() {
    let service = AgentSessionService::new(std::env::var_os("MFTP_CC_HOME").unwrap().into());
    let cancel = AtomicBool::new(false);
    let started = std::time::Instant::now();
    let mut last = None;
    let snap = service
        .scan(true, &cancel, |p| {
            let phase = Some((p.agent, p.total));
            if phase != last || p.total == Some(p.processed) {
                eprintln!(
                    "{:?} {:?} processed={} total={:?}",
                    started.elapsed(),
                    p.agent,
                    p.processed,
                    p.total
                );
                last = phase;
            }
        })
        .map_err(|err| err.code)
        .unwrap();
    let mut issues = std::collections::BTreeMap::new();
    for issue in &snap.issues {
        *issues
            .entry((issue.agent.slug(), &issue.error.code))
            .or_insert(0) += 1;
    }
    eprintln!(
        "elapsed={:?} complete={} total={} issues={issues:?}",
        started.elapsed(),
        snap.complete,
        snap.total
    );
    for source in &snap.sources {
        eprintln!(
            "{:?} available={} count={}",
            source.agent, source.available, source.count
        );
    }
    let source = snap
        .sources
        .iter()
        .find(|s| s.agent == SessionAgent::Antigravity)
        .unwrap();
    let mut input = query(&snap, "");
    input.agent = Some(source.agent);
    let page = service
        .query(input, &cancel)
        .map_err(|err| err.code)
        .unwrap();
    let mut chats = 0;
    let mut prompts = 0;
    let mut responses = 0;
    for item in &page.items {
        let mut next = Some(0);
        let mut user = false;
        let mut assistant = false;
        while let Some(offset) = next {
            let detail = service
                .detail(&snap.generation, &item.key, offset, 100, &cancel)
                .map_err(|err| err.code)
                .unwrap();
            for message in detail.messages {
                match message.role {
                    SessionRole::User if !message.continuation => {
                        user = true;
                        prompts += 1;
                    }
                    SessionRole::Assistant if !message.continuation => {
                        assistant = true;
                        responses += 1;
                    }
                    _ => {}
                }
            }
            next = detail.next_offset;
            assert!(next.is_none_or(|n| n > offset));
        }
        chats += u32::from(user && assistant);
    }
    eprintln!(
        "filtered={} chats with both roles={chats}, prompts={prompts}, responses={responses}",
        page.total
    );
    assert_eq!(source.count, page.total);
    assert!(chats > 0);
}

#[test]
fn wire_budget_cancellation_and_malformed_lengths() {
    let cancel = AtomicBool::new(false);
    for invalid in [&[0u8][..], &[10, 5, 3], &[255; 11]] {
        assert_eq!(
            Message::parse(invalid, &cancel).err().unwrap().code,
            CustomErrorCode::AgentSessionFormat.as_str()
        );
    }
    let mut nested = vec![];
    for _ in 0..13 {
        nested = field(1, nested);
    }
    let mut msg = Message::parse(&nested, &cancel).unwrap();
    for _ in 0..12 {
        msg = msg.child(1).unwrap();
    }
    assert_eq!(
        msg.child(1).err().unwrap().code,
        CustomErrorCode::AgentSessionLimit.as_str()
    );
    assert_eq!(
        Message::parse(&nested, &AtomicBool::new(true))
            .err()
            .unwrap()
            .code,
        CustomErrorCode::AgentSessionCancelled.as_str()
    );
    let f = Fixture::new();
    fs::File::create(directory(&f).join("large.pb"))
        .unwrap()
        .set_len(65 * 1024 * 1024)
        .unwrap();
    let service = AgentSessionService::new(f.0.clone());
    let snap = service.snapshot(true, &cancel).unwrap();
    assert_eq!(
        snap.issues[0].error.code,
        CustomErrorCode::AgentSessionLimit.as_str()
    );
}
