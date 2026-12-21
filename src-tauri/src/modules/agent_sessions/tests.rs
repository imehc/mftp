use std::path::{Path, PathBuf};
use std::sync::{atomic::AtomicBool, Arc};

use serde_json::json;

use super::{model::*, parser, text, AgentSessionService};

pub(super) struct Fixture(pub(super) PathBuf);

impl Fixture {
    pub(super) fn new() -> Self {
        let path = std::env::temp_dir().join(format!("mftp-session-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&path).unwrap();
        Self(path)
    }

    pub(super) fn write(&self, relative: &str, records: &[serde_json::Value]) -> PathBuf {
        let path = self.0.join(relative);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        let data = records
            .iter()
            .map(|record| record.to_string())
            .collect::<Vec<_>>()
            .join("\n")
            + "\n";
        std::fs::write(&path, data).unwrap();
        path
    }
}

impl Drop for Fixture {
    fn drop(&mut self) {
        std::fs::remove_dir_all(&self.0).unwrap();
    }
}

pub(super) fn query(snapshot: &AgentSessionsSnapshot, search: &str) -> AgentSessionQuery {
    AgentSessionQuery {
        sort: SessionSort::Updated,
        min_bytes: None,
        generation: snapshot.generation.clone(),
        agent: None,
        archived: None,
        search: search.into(),
        from: None,
        to: None,
        offset: 0,
        limit: 100,
    }
}

fn assert_unchanged(path: &Path, original: &[u8]) {
    assert_eq!(std::fs::read(path).unwrap(), original);
}

#[test]
fn progress_counts_candidates_and_skips_cached_snapshots() {
    let fixture = Fixture::new();
    fixture.write(
        ".gemini/tmp/a/chats/session-a.jsonl",
        &[json!({"sessionId":"hidden","kind":"subagent"})],
    );
    fixture.write(
        ".gemini/tmp/a/chats/session-b.jsonl",
        &[json!({"sessionId":"main","messages":[{"id":"u","type":"user","content":"hello"}]})],
    );
    fixture.write(
        ".gemini/antigravity-cli/conversations/bad.pb",
        &[json!({"bad":true})],
    );
    let service = AgentSessionService::new(fixture.0.clone());
    let cancel = AtomicBool::new(false);
    let mut reports = vec![];
    let result = service
        .scan(false, &cancel, |progress| reports.push(progress))
        .unwrap();
    assert_eq!(result.total, 1);
    assert!(!result.complete);
    assert!(reports
        .iter()
        .any(|p| p.agent == SessionAgent::Gemini && p.total.is_none()));
    let indexing: Vec<_> = reports.iter().filter(|p| p.total.is_some()).collect();
    assert!(indexing.iter().all(|p| p.total == Some(3)));
    assert_eq!(indexing.first().unwrap().processed, 0);
    assert_eq!(indexing.last().unwrap().processed, 3);
    assert!(indexing
        .windows(2)
        .all(|pair| pair[0].processed <= pair[1].processed));
    reports.clear();
    service
        .scan(false, &cancel, |progress| reports.push(progress))
        .unwrap();
    assert!(reports.is_empty());
    let cancelled = service.scan(true, &cancel, |_| {
        cancel.store(true, std::sync::atomic::Ordering::Release)
    });
    assert_eq!(cancelled.unwrap_err().code, "agent_sessions:cancelled");
    assert!(service.check_generation(&result.generation).is_ok());
}

#[test]
fn full_scan_shares_early_batches_between_cc_switch_and_large_sources() {
    let f = Fixture::new();
    let user =
        json!({"type":"response_item","payload":{"type":"message","role":"user","content":"u"}});
    for n in 0..40 {
        f.write(
            &format!(".codex/sessions/{n}.jsonl"),
            std::slice::from_ref(&user),
        );
    }
    f.write(
        ".workbuddy/projects/one.jsonl",
        &[json!({"type":"message","role":"user","content":"w"})],
    );
    let agy =
        f.0.join(".cc-switch/agy/profile/antigravity-cli/conversations");
    std::fs::create_dir_all(&agy).unwrap();
    // A bare trajectory with an ID and a single user query.
    std::fs::write(
        agy.join("one.pb"),
        b"\x0a\x01a\x12\x06\x9a\x01\x03\x0a\x01u",
    )
    .unwrap();
    let service = AgentSessionService::new(f.0.clone());
    let cancel = AtomicBool::new(false);
    let mut reports = vec![];
    let snapshot = service
        .scan(false, &cancel, |p| {
            if p.total.is_some() {
                reports.push(p);
            }
        })
        .unwrap();
    assert!(snapshot.complete);
    assert_eq!(snapshot.total, 42);
    for agent in [SessionAgent::Antigravity, SessionAgent::Workbuddy] {
        let first = reports.iter().find(|p| p.agent == agent).unwrap();
        assert!(first.processed < 40);
        let mut input = query(&snapshot, "");
        input.agent = Some(agent);
        assert_eq!(service.query(input, &cancel).unwrap().total, 1);
    }
    assert_eq!(reports.last().unwrap().processed, 42);
}

#[test]
fn search_matches_later_chinese_dialogue_and_returns_native_codex_id() {
    let fixture = Fixture::new();
    let path = fixture.write(".codex/sessions/2026/11/24/rollout-2026-11-24T12-00-00-native.jsonl", &[
        json!({"type":"session_meta","payload":{"id":"native-session-id","cwd":"/project"}}),
        json!({"type":"response_item","payload":{"type":"message","role":"user","content":[{"text":"# AGENTS.md instructions injected"}]}}),
        json!({"type":"response_item","payload":{"type":"message","role":"user","content":[{"text":"先打开项目"}]}}),
        json!({"type":"event_msg","payload":{"type":"user_message","message":"先打开项目"}}),
        json!({"type":"response_item","payload":{"type":"message","role":"assistant","content":[{"text":"已经找到棋盘恢复问题"}]}}),
    ]);
    let original = std::fs::read(&path).unwrap();
    let service = AgentSessionService::new(fixture.0.clone());
    let cancel = AtomicBool::new(false);
    let snapshot = service.snapshot(false, &cancel).unwrap();
    let page = service
        .query(query(&snapshot, "棋盘恢复"), &cancel)
        .unwrap();
    assert_eq!(page.items.len(), 1);
    assert_eq!(
        page.items[0].session_id.as_deref(),
        Some("native-session-id")
    );
    assert_eq!(page.items[0].match_index, Some(1));
    assert_eq!(page.items[0].message_count, 2);
    assert!(!page.items[0].key.contains("native-session-id"));
    assert_unchanged(&path, &original);
}

#[test]
fn three_sources_keep_equal_native_ids_separate_and_combine_date_filters() {
    let fixture = Fixture::new();
    fixture.write(
        ".claude/projects/project/same.jsonl",
        &[json!({"type":"user","sessionId":"same","message":{"content":"Claude 问题"}})],
    );
    fixture.write(".workbuddy/projects/project/same.jsonl", &[
        json!({"type":"ai-title","aiTitle":"本机查看器"}),
        json!({"type":"message","role":"user","timestamp":1795500000000i64,"content":[{"text":"WorkBuddy 问题"}]}),
    ]);
    let service = AgentSessionService::new(fixture.0.clone());
    let cancel = AtomicBool::new(false);
    let snapshot = service.snapshot(false, &cancel).unwrap();
    let page = service.query(query(&snapshot, "问题"), &cancel).unwrap();
    assert_eq!(page.total, 2);
    assert_ne!(page.items[0].key, page.items[1].key);
    let mut input = query(&snapshot, "问题");
    input.agent = Some(SessionAgent::Workbuddy);
    let selected = service.query(input.clone(), &cancel).unwrap();
    assert_eq!(selected.total, 1);
    input.from = Some(selected.items[0].updated_at + 1.0);
    assert_eq!(service.query(input, &cancel).unwrap().total, 0);
}

#[test]
fn malformed_lines_are_reported_and_pagination_preserves_message_indices() {
    let fixture = Fixture::new();
    let path = fixture.write(
        ".workbuddy/projects/project/native.jsonl",
        &[
            json!({"type":"message","role":"user","content":[{"text":"one"}]}),
            json!({"type":"message","role":"assistant","content":[{"text":"two"}]}),
        ],
    );
    use std::io::Write;
    std::fs::OpenOptions::new()
        .append(true)
        .open(&path)
        .unwrap()
        .write_all(b"{broken\n")
        .unwrap();
    let service = AgentSessionService::new(fixture.0.clone());
    let cancel = AtomicBool::new(false);
    let snapshot = service.snapshot(false, &cancel).unwrap();
    assert!(!snapshot.complete);
    assert_eq!(snapshot.issues.len(), 1);
    let page = service.query(query(&snapshot, ""), &cancel).unwrap();
    let first = service
        .detail(&snapshot.generation, &page.items[0].key, 0, 1, &cancel)
        .unwrap();
    assert_eq!(first.next_offset, Some(1));
    let second = service
        .detail(&snapshot.generation, &page.items[0].key, 1, 1, &cancel)
        .unwrap();
    assert_eq!(second.messages[0].index, 1);
    assert_eq!(second.next_offset, None);
}

#[test]
fn changed_files_require_refresh_and_cancel_retains_busy_until_worker_exits() {
    let fixture = Fixture::new();
    let path = fixture.write(
        ".claude/projects/project/id.jsonl",
        &[json!({"type":"user","message":{"content":"before"}})],
    );
    let service = Arc::new(AgentSessionService::new(fixture.0.clone()));
    let cancel = AtomicBool::new(false);
    let snapshot = service.snapshot(false, &cancel).unwrap();
    let page = service.query(query(&snapshot, ""), &cancel).unwrap();
    std::fs::write(path, "{}\n").unwrap();
    assert_eq!(
        service
            .detail(&snapshot.generation, &page.items[0].key, 0, 100, &cancel)
            .unwrap_err()
            .code,
        "agent_sessions:changed"
    );
    let request = service.begin("reader".into()).unwrap();
    service.cancel("reader");
    assert!(service.is_busy().unwrap());
    assert!(service.snapshot(true, &request.cancel).is_err());
    drop(request);
    assert!(!service.is_busy().unwrap());
}

#[test]
fn codex_without_session_meta_does_not_invent_an_id_from_rollout_path() {
    let fixture = Fixture::new();
    let path = fixture.write("unknown.jsonl", &[json!({"type":"response_item","payload":{"type":"message","role":"user","content":[{"text":"question"}]}})]);
    let parsed = parser::visit(
        &path,
        SessionAgent::Codex,
        &AtomicBool::new(false),
        |_, _| Ok(()),
    )
    .unwrap();
    assert_eq!(parsed.id, None);
}

#[test]
fn context_cleanup_unicode_excerpt_and_credentials_use_safe_boundaries() {
    assert_eq!(
        text::clean_user(
            "<system-reminder>context<user_query>真实提问</user_query></system-reminder>"
        ),
        "真实提问"
    );
    assert_eq!(
        text::clean_user("<task-notification>done</task-notification>"),
        ""
    );
    assert!(text::excerpt("İstanbul 你好内容", "你好").contains("你好"));
    assert!(!text::safe_preview("{\"password\":\"do-not-cache\"}").contains("do-not-cache"));
}

#[test]
fn large_conversations_stream_without_dropping_records_or_long_message_tails() {
    let fixture = Fixture::new();
    let long = "a".repeat(70_000) + "最后需要找到这里";
    let path = fixture.write(".workbuddy/projects/project/long.jsonl", &[json!({"type":"message","role":"assistant","content":[{"text":long}],"providerData":{"requestModelName":"actual-model"}})]);
    let mut parts = Vec::new();
    let parsed = parser::visit(
        &path,
        SessionAgent::Workbuddy,
        &AtomicBool::new(false),
        |message, _| {
            parts.push(message);
            Ok(())
        },
    )
    .unwrap();
    assert!(parsed.complete);
    assert_eq!(parsed.count, 1);
    assert_eq!(parts.len(), 3);
    assert_eq!(
        parts
            .iter()
            .map(|message| message.text.as_str())
            .collect::<String>(),
        long
    );
    assert_eq!(parts[2].model.as_deref(), Some("actual-model"));
    assert!(parts[2].continuation);
    let service = AgentSessionService::new(fixture.0.clone());
    let cancel = AtomicBool::new(false);
    let snapshot = service.snapshot(false, &cancel).unwrap();
    let result = service
        .query(query(&snapshot, "最后需要找到"), &cancel)
        .unwrap();
    assert_eq!(result.total, 1);
    assert_eq!(result.items[0].match_index, Some(2));
}

#[test]
fn local_and_inline_images_are_read_on_demand_and_reject_escaped_paths() {
    use base64::{engine::general_purpose::STANDARD, Engine};
    let fixture = Fixture::new();
    let mut bytes = std::io::Cursor::new(Vec::new());
    image::DynamicImage::new_rgb8(2, 2)
        .write_to(&mut bytes, image::ImageFormat::Png)
        .unwrap();
    let data = STANDARD.encode(bytes.into_inner());
    fixture.write(".claude/projects/project/image.jsonl", &[
        json!({"type":"user","message":{"content":[{"type":"text","text":"看这张截图"},{"type":"image","source":{"type":"base64","data":data}}]}}),
        json!({"type":"assistant","message":{"model":"recorded-model","content":[{"type":"text","text":"已看到图片"}]}}),
    ]);
    fixture.write(".workbuddy/projects/project/blocked.jsonl", &[
        json!({"type":"message","role":"user","content":[{"type":"text","text":"outside"},{"type":"image_blob_ref","blob_path":"/etc/hosts","original_filename":"not-an-image"}]}),
    ]);
    let service = AgentSessionService::new(fixture.0.clone());
    let cancel = AtomicBool::new(false);
    let snapshot = service.snapshot(false, &cancel).unwrap();
    let page = service.query(query(&snapshot, "截图"), &cancel).unwrap();
    let key = &page.items[0].key;
    assert_eq!(page.items[0].model.as_deref(), Some("recorded-model"));
    let detail = service
        .detail(&snapshot.generation, key, 0, 100, &cancel)
        .unwrap();
    assert_eq!(detail.messages[0].images.len(), 1);
    let payload = service
        .image(&snapshot.generation, key, 0, 0, &cancel)
        .unwrap();
    assert_eq!(payload.mime, "image/png");
    assert_eq!(payload.data_base64, data);
    let blocked = service.query(query(&snapshot, "outside"), &cancel).unwrap();
    assert!(service
        .image(&snapshot.generation, &blocked.items[0].key, 0, 0, &cancel)
        .is_err());
}

#[test]
fn archived_codex_sessions_remain_searchable_and_filter_separately() {
    let fixture = Fixture::new();
    fixture.write(".codex/archived_sessions/rollout-archived.jsonl", &[
        json!({"type":"session_meta","payload":{"id":"archived-native-id"}}),
        json!({"type":"response_item","payload":{"type":"message","role":"user","content":[{"text":"归档的对话"}]}}),
    ]);
    let service = AgentSessionService::new(fixture.0.clone());
    let cancel = AtomicBool::new(false);
    let snapshot = service.snapshot(false, &cancel).unwrap();
    assert_eq!(snapshot.sources.len(), 9);
    assert_eq!(
        snapshot
            .sources
            .iter()
            .find(|source| source.agent == SessionAgent::Codex)
            .unwrap()
            .count,
        1
    );
    let mut input = query(&snapshot, "归档");
    input.archived = Some(true);
    let page = service.query(input.clone(), &cancel).unwrap();
    assert_eq!(
        page.items[0].session_id.as_deref(),
        Some("archived-native-id")
    );
    assert!(page.items[0].archived);
    input.archived = Some(false);
    assert_eq!(service.query(input, &cancel).unwrap().total, 0);
}

#[test]
fn referenced_session_ids_do_not_override_codex_native_identity() {
    let fixture = Fixture::new();
    let native = "01a1f705-4cd1-78e1-9773-6b9dbaae3fca";
    let path = fixture.write(&format!("rollout-2026-11-20T11-34-42-{native}.jsonl"), &[
        json!({"type":"session_meta","payload":{"id":native}}),
        json!({"type":"compacted","sessionId":"other-session-reference"}),
        json!({"type":"response_item","payload":{"type":"message","role":"user","content":[{"text":"真实内容"}]}}),
    ]);
    let parsed = parser::visit(
        &path,
        SessionAgent::Codex,
        &AtomicBool::new(false),
        |_, _| Ok(()),
    )
    .unwrap();
    assert_eq!(parsed.id.as_deref(), Some(native));
    assert_eq!(parsed.count, 1);
}

#[test]
fn appending_records_keeps_existing_pages_readable_until_explicit_refresh() {
    use std::io::Write;
    let fixture = Fixture::new();
    let path = fixture.write(
        ".workbuddy/projects/project/append.jsonl",
        &[json!({"type":"message","role":"user","content":[{"text":"已有内容"}]})],
    );
    let service = AgentSessionService::new(fixture.0.clone());
    let cancel = AtomicBool::new(false);
    let snapshot = service.snapshot(false, &cancel).unwrap();
    let page = service.query(query(&snapshot, ""), &cancel).unwrap();
    std::fs::OpenOptions::new()
        .append(true)
        .open(&path)
        .unwrap()
        .write_all(
            (json!({"type":"message","role":"assistant","content":[{"text":"追加内容"}]})
                .to_string()
                + "\n")
                .as_bytes(),
        )
        .unwrap();
    let before = service
        .detail(&snapshot.generation, &page.items[0].key, 0, 100, &cancel)
        .unwrap();
    assert_eq!(before.total, 1);
    let refreshed = service.snapshot(true, &cancel).unwrap();
    let after = service
        .detail(&refreshed.generation, &page.items[0].key, 0, 100, &cancel)
        .unwrap();
    assert_eq!(after.total, 2);
}

#[test]
fn query_with_progress_reports_only_during_text_search() {
    let fixture = Fixture::new();
    fixture.write(
        ".workbuddy/projects/project/alpha.jsonl",
        &[json!({"type":"message","role":"user","content":[{"text":"needle-token match"}]})],
    );
    fixture.write(
        ".workbuddy/projects/project/beta.jsonl",
        &[json!({"type":"message","role":"user","content":[{"text":"unrelated message"}]})],
    );
    let service = AgentSessionService::new(fixture.0.clone());
    let cancel = AtomicBool::new(false);
    let snapshot = service.snapshot(false, &cancel).unwrap();

    let mut empty_reports = Vec::new();
    let all = service
        .query_with_progress(query(&snapshot, ""), &cancel, |p| empty_reports.push(p))
        .unwrap();
    assert_eq!(all.items.len(), 2);
    assert!(empty_reports.is_empty());

    let mut search_reports = Vec::new();
    let matched = service
        .query_with_progress(query(&snapshot, "needle-token"), &cancel, |p| {
            search_reports.push(p);
        })
        .unwrap();
    assert_eq!(matched.items.len(), 1);
    assert!(!search_reports.is_empty());
    assert!(search_reports.iter().all(|p| p.total == 2));
    assert!(search_reports[0].scanned >= 1);
    assert!(search_reports.last().unwrap().scanned <= 2);
}

#[test]
fn chat_only_detail_pages_visible_messages_and_anchors_on_match() {
    let fixture = Fixture::new();
    let path = fixture.0.join(".local/share/opencode/opencode.db");
    std::fs::create_dir_all(path.parent().unwrap()).unwrap();
    let connection = rusqlite::Connection::open(&path).unwrap();
    connection
        .execute_batch(
            "CREATE TABLE session_v2(id TEXT PRIMARY KEY,title TEXT,directory TEXT,model TEXT,time_created INTEGER,time_updated INTEGER,time_archived INTEGER);
             CREATE TABLE session_message(id TEXT,session_id TEXT,type TEXT,seq INTEGER,data TEXT,time_created INTEGER);
             CREATE TABLE session_part(message_id TEXT NOT NULL,session_id TEXT NOT NULL,ordinal INTEGER NOT NULL,type TEXT NOT NULL,call_id TEXT,time_created INTEGER NOT NULL,time_updated INTEGER NOT NULL,data TEXT NOT NULL);",
        )
        .unwrap();
    connection
        .execute(
            "INSERT INTO session_v2 VALUES('ses_sparse','Sparse chat','/fixture',NULL,1790000000000,1790000001000,NULL)",
            [],
        )
        .unwrap();
    connection
        .execute(
            "INSERT INTO session_message VALUES('m0','ses_sparse','user',1,?1,1790000000000)",
            [json!({"text": "question"}).to_string()],
        )
        .unwrap();
    for seq in 1..=120 {
        let id = format!("m{seq}");
        let time = 1_790_000_000_000i64 + seq;
        connection
            .execute(
                "INSERT INTO session_message VALUES(?1,'ses_sparse','assistant',?2,?3,?4)",
                rusqlite::params![
                    id,
                    seq + 1,
                    json!({"model": {"id": "fixture"}, "content": []}).to_string(),
                    time
                ],
            )
            .unwrap();
        connection
            .execute(
                "INSERT INTO session_part VALUES(?1,'ses_sparse',0,'reasoning',NULL,?2,?2,?3)",
                rusqlite::params![
                    id,
                    time,
                    json!({"type": "reasoning", "text": format!("thinking {seq}")}).to_string()
                ],
            )
            .unwrap();
        connection
            .execute(
                "INSERT INTO session_part VALUES(?1,'ses_sparse',1,'tool','call',?2,?2,?3)",
                rusqlite::params![
                    id,
                    time,
                    json!({"type": "tool", "name": "shell", "state": {"input": {}, "content": [{"type": "text", "text": format!("tool output {seq}")}]}}).to_string()
                ],
            )
            .unwrap();
        if seq % 30 == 0 {
            connection
                .execute(
                    "INSERT INTO session_part VALUES(?1,'ses_sparse',2,'text',NULL,?2,?2,?3)",
                    rusqlite::params![
                        id,
                        time,
                        json!({"type": "text", "text": format!("answer {seq}")}).to_string()
                    ],
                )
                .unwrap();
        }
    }
    drop(connection);
    let service = AgentSessionService::new(fixture.0.clone());
    let cancel = AtomicBool::new(false);
    let snapshot = service.snapshot(false, &cancel).unwrap();
    let page = service.query(query(&snapshot, ""), &cancel).unwrap();
    let key = page.items[0].key.as_str();

    let first = service
        .detail_page(&snapshot.generation, key, None, 2, true, None, &cancel)
        .unwrap();
    assert_eq!(
        (first.offset, first.total, first.unfiltered_total),
        (0, 5, 245)
    );
    assert_eq!(first.messages.len(), 2);
    assert_eq!(first.next_offset, Some(2));
    assert!(first
        .messages
        .iter()
        .all(|message| matches!(message.role, SessionRole::User | SessionRole::Assistant)));
    let second = service
        .detail_page(
            &snapshot.generation,
            key,
            first.next_offset,
            2,
            true,
            None,
            &cancel,
        )
        .unwrap();
    assert_eq!(
        (second.offset, second.messages.len(), second.next_offset),
        (2, 2, Some(4))
    );
    let third = service
        .detail_page(
            &snapshot.generation,
            key,
            second.next_offset,
            2,
            true,
            None,
            &cancel,
        )
        .unwrap();
    assert_eq!(
        (third.offset, third.messages.len(), third.next_offset),
        (4, 1, None)
    );
    assert_eq!(third.messages[0].text, "answer 120");

    let full = service
        .detail_page(
            &snapshot.generation,
            key,
            Some(200),
            100,
            false,
            None,
            &cancel,
        )
        .unwrap();
    assert_eq!((full.total, full.unfiltered_total), (245, 245));
    let matched = full
        .messages
        .iter()
        .find(|message| {
            message.role == SessionRole::Tool && message.text.contains("tool output 100")
        })
        .unwrap();
    let anchored = service
        .detail_page(
            &snapshot.generation,
            key,
            None,
            2,
            true,
            Some(matched.index),
            &cancel,
        )
        .unwrap();
    assert_eq!(
        (anchored.offset, anchored.total, anchored.unfiltered_total),
        (4, 6, 245)
    );
    assert_eq!(anchored.messages[0].index, matched.index);
    assert_eq!(anchored.messages[1].text, "answer 120");
    assert_eq!(anchored.next_offset, None);
}
