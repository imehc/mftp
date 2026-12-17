use std::{fs, io::Write, sync::atomic::AtomicBool};

use serde_json::json;

use super::tests::{query, Fixture};
use super::{gemini, model::*, AgentSessionService};
use crate::error::CustomErrorCode;

const LOG: &str = ".gemini/tmp/p/chats/session-test.jsonl";
const PNG: &str =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

#[test]
fn replay_snapshot_edits_and_pin_prefix() {
    let fixture = Fixture::new();
    let path = fixture.write(LOG, &[
        json!({"sessionId":"main","directories":["/from-header"],"startTime":"2026-12-01T00:00:00Z"}),
        json!({"type":"user","id":"u","content":"ask"}),
        json!({"type":"gemini","id":"a","content":"obsolete"}),
        json!({"type":"info","id":"i","content":"note"}),
        json!({"type":"warning","id":"d","content":"removed"}),
        json!({"type":"gemini","id":"a","content":"final","model":"fixture-model","thoughts":[{"subject":"reason"}],"toolCalls":[{"id":"t","name":"test","args":{"n":1}}]}),
        json!({"$patch":{"id":"u","content":"question","updates":[{"id":"a","toolCalls":[{"id":"t","result":"needle"}]}],"orderIds":["i","a"],"removeIds":["d"]}}),
        json!({"type":"user","id":"r","content":[{"functionResponse":{"id":"t","response":"duplicate"}},{"functionResponse":{"id":"other","response":"separate"}}]}),
        json!({"type":"user","id":"x","content":"rolled back"}),
        json!({"$rewindTo":"x"}),
        json!({"$set":{"summary":"title","lastUpdated":"2026-12-01T00:01:00Z"}})
    ]);
    let service = AgentSessionService::new(fixture.0.clone());
    let cancel = AtomicBool::new(false);
    let snap = service.snapshot(true, &cancel).unwrap();
    assert!(snap.complete);
    let page = service.query(query(&snap, "needle"), &cancel).unwrap();
    let summary = &page.items[0];
    assert_eq!(summary.agent, SessionAgent::Gemini);
    assert_eq!(summary.match_index, Some(3));
    assert_eq!(summary.model.as_deref(), Some("fixture-model"));
    assert_eq!(summary.message_count, 2);
    assert_eq!(summary.title, "title");
    assert_eq!(summary.cwd, "/from-header");
    assert_eq!(summary.updated_at - summary.created_at.unwrap(), 60_000.);
    writeln!(
        fs::OpenOptions::new().append(true).open(path).unwrap(),
        "{}",
        json!({"$rewindTo":"unknown"})
    )
    .unwrap();
    let detail = service
        .detail(&snap.generation, &summary.key, 0, 4, &cancel)
        .unwrap();
    assert_eq!(detail.total, 6);
    assert_eq!(detail.next_offset, Some(4));
    assert_eq!(detail.messages[0].text, "question");
    assert_eq!(detail.messages[1].text, "note");
    assert_eq!(detail.messages[2].role, SessionRole::Thinking);
    let tail = service
        .detail(&snap.generation, &summary.key, 4, 4, &cancel)
        .unwrap();
    assert_eq!(tail.messages[0].text, "final");
    assert_eq!(tail.messages[1].text, "separate");
    assert_eq!(service.snapshot(true, &cancel).unwrap().total, 0);
}

#[test]
fn main_chats_only_and_project_precedence() {
    let f = Fixture::new();
    let legacy = json!({"sessionId":"legacy","messages":[
        {"type":"user","id":"c","content":"<session_context>ignore"},
        {"type":"user","id":"e","content":"Here is the user's editor context as a JSON object."},
        {"type":"user","id":"u","content":[{"text":"preview"},{"inlineData":{"mimeType":"image/png","data":PNG}},{"fileData":{"mimeType":"image/png","fileUri":"https://invalid.local/test.png"}}]}
    ]});
    let messages = std::slice::from_ref(&legacy);
    f.write(".gemini/tmp/p/chats/session-old.json", messages);
    f.write(".gemini/tmp/p/chats/sub/session-child.jsonl", messages);
    f.write(".gemini/tmp/p/chats/unrelated.json", messages);
    f.write(LOG, &[legacy, json!({"$set":{"kind":"subagent"}})]);
    f.write(
        ".gemini/projects.json",
        &[json!({"projects":{"/mapped":"p"}})],
    );
    let service = AgentSessionService::new(f.0.clone());
    let cancel = AtomicBool::new(false);
    let snap = service.snapshot(true, &cancel).unwrap();
    assert!(snap.complete);
    assert_eq!(snap.total, 1);
    let page = service.query(query(&snap, ""), &cancel).unwrap();
    let summary = &page.items[0];
    assert_eq!(summary.message_count, 1);
    assert_eq!(summary.preview, "preview");
    assert_eq!(summary.cwd, "/mapped");
    let detail = service
        .detail(&snap.generation, &summary.key, 0, 5, &cancel)
        .unwrap();
    assert_eq!(detail.messages[0].role, SessionRole::System);
    assert_eq!(detail.messages[1].role, SessionRole::System);
    assert_eq!(detail.messages[2].images.len(), 1);
    assert_eq!(
        service
            .image(&snap.generation, &summary.key, 2, 0, &cancel)
            .unwrap()
            .mime,
        "image/png"
    );
    fs::write(f.0.join(".gemini/tmp/p/.project_root"), " /marker\n").unwrap();
    let refreshed = service.snapshot(true, &cancel).unwrap();
    assert_eq!(
        service.query(query(&refreshed, ""), &cancel).unwrap().items[0].cwd,
        "/marker"
    );
}

#[test]
fn replace_messages_and_bound_reads() {
    let f = Fixture::new();
    let path = f.write(
        LOG,
        &[
            json!({"sessionId":"test","messages":[{"id":"old","type":"user","content":"before"}]}),
            json!({"$set":{"messages":[{"id":"new","type":"user","content":"after"}]}}),
        ],
    );
    let read = |length, stop| gemini::visit(&path, length, &AtomicBool::new(stop), |_, _| Ok(()));
    let len = path.metadata().unwrap().len();
    assert_eq!(read(len, false).unwrap().preview, "after");
    assert_eq!(
        read(len, true).err().unwrap().code,
        CustomErrorCode::AgentSessionCancelled.as_str()
    );
    assert_eq!(
        read(u64::MAX, false).err().unwrap().code,
        CustomErrorCode::AgentSessionLimit.as_str()
    );
}

#[test]
#[ignore = "explicit, read-only local Gemini CLI acceptance"]
fn local_gemini_check() {
    let root = std::env::var_os("MFTP_GEMINI_CHATS").unwrap();
    let mut checked = 0;
    for entry in fs::read_dir(root).unwrap() {
        let path = entry.unwrap().path().canonicalize().unwrap();
        let name = path.file_name().unwrap().to_string_lossy();
        if !name.starts_with("session-") || !name.ends_with(".jsonl") {
            continue;
        }
        let mut roles = [0; 5];
        let out = gemini::visit(
            &path,
            path.metadata().unwrap().len(),
            &AtomicBool::new(false),
            |msg, _| {
                if !msg.continuation {
                    roles[msg.role as usize] += 1;
                }
                Ok(())
            },
        )
        .unwrap();
        assert!(out.complete && !out.title.is_empty() && !out.preview.is_empty());
        assert!(out.cwd.ends_with("/mftp") && out.model.is_some());
        assert!(!out.preview.starts_with("<session_context>"));
        assert_eq!(out.count, roles[0] + roles[1]);
        eprintln!("roles (user,assistant,tool,thinking,system): {roles:?}");
        checked += 1;
    }
    assert!(checked > 0);
}
