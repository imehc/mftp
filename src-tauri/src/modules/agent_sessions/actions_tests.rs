use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;
use std::time::Duration;

use rusqlite::{params, Connection};
use serde_json::json;

use super::model::{AgentSessionAction, AgentSessionActions, SessionAgent};
use super::tests::{query, Fixture};
use super::AgentSessionService;
use crate::core::diagnostics::{DiagnosticDetail, DiagnosticStatus, Diagnostics};
use crate::error::CustomErrorCode;

fn write_script(dir: &Path, name: &str, body: &str) -> PathBuf {
    fs::create_dir_all(dir).unwrap();
    let path = dir.join(name);
    fs::write(&path, format!("#!/bin/sh\nset -eu\n{body}\n")).unwrap();
    let mut perms = fs::metadata(&path).unwrap().permissions();
    perms.set_mode(0o755);
    fs::set_permissions(&path, perms).unwrap();
    path
}

fn write_codex_session(fixture: &Fixture, rel: &str, id: &str, text: &str) -> PathBuf {
    fixture.write(
        rel,
        &[
            json!({"type":"session_meta","payload":{"id":id,"cwd":"/tmp/demo"}}),
            json!({"type":"response_item","payload":{"type":"message","role":"user","content":text}}),
        ],
    )
}

fn write_opencode_db(fixture: &Fixture, id: &str) -> PathBuf {
    let path = fixture.0.join(".local/share/opencode/opencode.db");
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    let conn = Connection::open(&path).unwrap();
    conn.execute_batch(
        "CREATE TABLE session_v2(id TEXT PRIMARY KEY,title TEXT,directory TEXT,model TEXT,time_created INTEGER,time_updated INTEGER,time_archived INTEGER);
         CREATE TABLE session_message(id TEXT,session_id TEXT,type TEXT,seq INTEGER,data TEXT,time_created INTEGER);",
    )
    .unwrap();
    conn.execute(
        "INSERT INTO session_v2 VALUES(?1,'OpenCode session','/tmp/demo',NULL,1790000000000,1790000010000,NULL)",
        params![id],
    )
    .unwrap();
    conn.execute(
        "INSERT INTO session_message VALUES('m1',?1,'user',1,?2,1790000005000)",
        params![id, json!({"text":"hello opencode"}).to_string()],
    )
    .unwrap();
    path
}

fn write_antigravity_db(fixture: &Fixture, rel: &str, id: &str) -> PathBuf {
    let path = fixture.0.join(rel);
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    let conn = Connection::open(&path).unwrap();
    conn.execute_batch(
        "CREATE TABLE trajectory_meta(trajectory_id TEXT,cascade_id TEXT);
         CREATE TABLE trajectory_metadata_blob(id TEXT,data BLOB);
         CREATE TABLE steps(idx INTEGER PRIMARY KEY,step_type INTEGER,metadata BLOB,error_details BLOB,step_payload BLOB);",
    )
    .unwrap();
    conn.execute("INSERT INTO trajectory_meta VALUES(?1,?1)", params![id])
        .unwrap();
    // Minimal protobuf message: field 19 (user input) -> field 1 (items) -> field 1 (text) = "hi".
    let user_payload = [0x9a_u8, 0x01, 0x06, 0x0a, 0x04, 0x0a, 0x02, b'h', b'i'];
    conn.execute(
        "INSERT INTO steps(idx,step_payload) VALUES(1,?1)",
        params![user_payload.as_slice()],
    )
    .unwrap();
    path
}

#[test]
fn missing_clis_hide_actions_and_reject_mutations() {
    let fixture = Fixture::new();
    let codex_id = "019a20cb-2bff-7922-8e21-843bb7cc7477";
    write_codex_session(
        &fixture,
        ".codex/sessions/2026/12/18/rollout-019a20cb-2bff-7922-8e21-843bb7cc7477.jsonl",
        codex_id,
        "hello codex",
    );
    write_opencode_db(&fixture, "ses_12345");
    write_antigravity_db(
        &fixture,
        ".gemini/antigravity-cli/conversations/conv-1.db",
        "conv-1",
    );
    fixture.write(
        ".claude/projects/demo/claude-1.jsonl",
        &[json!({"sessionId":"claude-1","type":"user","message":{"role":"user","content":"hi"}})],
    );

    let bin = fixture.0.join("empty-bin");
    fs::create_dir_all(&bin).unwrap();
    let service = AgentSessionService::new(fixture.0.clone())
        .with_cli_search_dirs(vec![bin], Duration::from_secs(5));
    let cancel = AtomicBool::new(false);
    let snapshot = service.snapshot(false, &cancel).unwrap();
    let page = service.query(query(&snapshot, ""), &cancel).unwrap();
    assert_eq!(page.items.len(), 4);
    for item in &page.items {
        assert_eq!(item.actions, AgentSessionActions::default());
        let err = service
            .mutate(
                &snapshot.generation,
                &item.key,
                AgentSessionAction::Delete,
                None,
            )
            .unwrap_err();
        assert_eq!(
            err.code,
            CustomErrorCode::AgentSessionActionUnsupported.as_str()
        );
    }
}

#[test]
fn codex_archive_unarchive_and_delete_use_official_cli_and_refresh_index() {
    let fixture = Fixture::new();
    let id = "019a20cb-2bff-7922-8e21-843bb7cc7477";
    let active_rel = format!(".codex/sessions/2026/12/18/rollout-{id}.jsonl");
    let archived_rel = format!(".codex/archived_sessions/rollout-{id}.jsonl");
    let active_path = write_codex_session(&fixture, &active_rel, id, "codex task");
    let archived_path = fixture.0.join(&archived_rel);
    // Non-UUID session ID should not advertise CLI actions.
    write_codex_session(
        &fixture,
        ".codex/sessions/non-uuid.jsonl",
        "not-a-uuid",
        "skip",
    );

    let bin = fixture.0.join("bin");
    let log_file = fixture.0.join("codex.log");
    write_script(
        &bin,
        "codex",
        &format!(
            r#"
case "${{1:-}}" in
  --help)
    cat <<'EOF'
Commands:
  archive    Archive a saved session
  unarchive  Unarchive a saved session
  delete     Permanently delete a saved session
EOF
    exit 0
    ;;
  delete)
    if [ "${{2:-}}" = "--help" ]; then
      echo "      --force  Delete without prompting"
      exit 0
    fi
    printf '%s\n' "$*" >> "{log}"
    rm -f "{active}" "{archived}"
    echo "deleted $3"
    exit 0
    ;;
  archive)
    printf '%s\n' "$*" >> "{log}"
    mkdir -p "$(dirname "{archived}")"
    mv "{active}" "{archived}"
    echo "archived $2"
    exit 0
    ;;
  unarchive)
    printf '%s\n' "$*" >> "{log}"
    mkdir -p "$(dirname "{active}")"
    mv "{archived}" "{active}"
    echo "unarchived $2"
    exit 0
    ;;
esac
exit 2
"#,
            log = log_file.display(),
            active = active_path.display(),
            archived = archived_path.display(),
        ),
    );

    let cache_dir = fixture.0.join("cache");
    let service = AgentSessionService::new(fixture.0.clone())
        .with_cache(Some(cache_dir))
        .with_cli_search_dirs(vec![bin.clone()], Duration::from_secs(5));
    let cancel = AtomicBool::new(false);
    let diagnostics = Diagnostics::default();

    let snap = service.snapshot(false, &cancel).unwrap();
    let page = service.query(query(&snap, ""), &cancel).unwrap();
    let valid = page
        .items
        .iter()
        .find(|item| item.session_id.as_deref() == Some(id))
        .unwrap();
    assert_eq!(
        valid.actions,
        AgentSessionActions {
            archive: true,
            unarchive: false,
            delete: true,
        }
    );
    let invalid = page
        .items
        .iter()
        .find(|item| item.session_id.as_deref() == Some("not-a-uuid"))
        .unwrap();
    assert_eq!(invalid.actions, AgentSessionActions::default());

    // Archive via CLI
    let archived_res = service
        .mutate(
            &snap.generation,
            &valid.key,
            AgentSessionAction::Archive,
            Some(&diagnostics),
        )
        .unwrap();
    let archived_key = archived_res.session_key.clone().unwrap();
    assert_ne!(archived_key, valid.key);
    let page_after_archive = service
        .query(query(&archived_res.snapshot, ""), &cancel)
        .unwrap();
    let archived_item = page_after_archive
        .items
        .iter()
        .find(|item| item.key == archived_key)
        .unwrap();
    assert!(archived_item.archived);
    assert_eq!(
        archived_item.actions,
        AgentSessionActions {
            archive: false,
            unarchive: true,
            delete: true,
        }
    );

    // Unarchive via CLI
    let unarchived_res = service
        .mutate(
            &archived_res.snapshot.generation,
            &archived_key,
            AgentSessionAction::Unarchive,
            Some(&diagnostics),
        )
        .unwrap();
    let unarchived_key = unarchived_res.session_key.clone().unwrap();
    let page_after_unarchive = service
        .query(query(&unarchived_res.snapshot, ""), &cancel)
        .unwrap();
    let restored = page_after_unarchive
        .items
        .iter()
        .find(|item| item.key == unarchived_key)
        .unwrap();
    assert!(!restored.archived);
    assert!(restored.actions.archive);

    // Delete via CLI
    let deleted_res = service
        .mutate(
            &unarchived_res.snapshot.generation,
            &unarchived_key,
            AgentSessionAction::Delete,
            Some(&diagnostics),
        )
        .unwrap();
    assert!(deleted_res.session_key.is_none());
    assert_eq!(deleted_res.snapshot.total, 1);

    let logged = fs::read_to_string(&log_file).unwrap();
    let lines: Vec<_> = logged.lines().collect();
    assert_eq!(
        lines,
        vec![
            format!("archive {id}"),
            format!("unarchive {id}"),
            format!("delete --force {id}"),
        ]
    );

    // Removing the CLI and refreshing clears actions even on cached summaries.
    fs::remove_file(bin.join("codex")).unwrap();
    let after_remove = service.snapshot(true, &cancel).unwrap();
    let page_after_remove = service.query(query(&after_remove, ""), &cancel).unwrap();
    assert_eq!(
        page_after_remove.items[0].actions,
        AgentSessionActions::default()
    );
}

#[test]
fn opencode_and_default_antigravity_delete_work_while_cc_switch_is_excluded() {
    let fixture = Fixture::new();
    let opencode_db = write_opencode_db(&fixture, "ses_abc123");
    let agy_default = write_antigravity_db(
        &fixture,
        ".gemini/antigravity-cli/conversations/conv-default.db",
        "conv-default",
    );
    write_antigravity_db(
        &fixture,
        ".cc-switch/agy/work/antigravity-cli/conversations/conv-profile.db",
        "conv-profile",
    );

    let bin = fixture.0.join("bin");
    let calls = fixture.0.join("calls.log");
    write_script(
        &bin,
        "opencode",
        &format!(
            r#"
if [ "${{1:-}}" = "session" ] && [ "${{2:-}}" = "--help" ]; then
  echo "  delete    Delete a session"
  exit 0
fi
if [ "${{1:-}}" = "session" ] && [ "${{2:-}}" = "delete" ]; then
  printf 'opencode %s\n' "$*" >> "{calls}"
  sqlite3 "{db}" "DELETE FROM session_message WHERE session_id='$3'; DELETE FROM session_v2 WHERE id='$3';"
  exit 0
fi
exit 2
"#,
            calls = calls.display(),
            db = opencode_db.display(),
        ),
    );
    write_script(
        &bin,
        "agy",
        &format!(
            r#"
if [ "${{1:-}}" = "conversations" ] && [ "${{2:-}}" = "clean" ] && [ "${{3:-}}" = "--help" ]; then
  echo "  --yes  Skip confirmation prompt"
  exit 0
fi
if [ "${{1:-}}" = "conversations" ] && [ "${{2:-}}" = "clean" ] && [ "${{3:-}}" = "--yes" ]; then
  printf 'agy %s\n' "$*" >> "{calls}"
  rm -f "{agy_default}"
  exit 0
fi
exit 2
"#,
            calls = calls.display(),
            agy_default = agy_default.display(),
        ),
    );

    let service = AgentSessionService::new(fixture.0.clone())
        .with_cli_search_dirs(vec![bin], Duration::from_secs(5));
    let cancel = AtomicBool::new(false);
    let snap = service.snapshot(false, &cancel).unwrap();
    let page = service.query(query(&snap, ""), &cancel).unwrap();

    let opencode = page
        .items
        .iter()
        .find(|item| item.agent == SessionAgent::Opencode)
        .unwrap();
    assert_eq!(
        opencode.actions,
        AgentSessionActions {
            archive: false,
            unarchive: false,
            delete: true,
        }
    );

    let default_agy = page
        .items
        .iter()
        .find(|item| item.session_id.as_deref() == Some("conv-default"))
        .unwrap();
    assert!(default_agy.actions.delete);

    let profile_agy = page
        .items
        .iter()
        .find(|item| item.session_id.as_deref() == Some("conv-profile"))
        .unwrap();
    assert_eq!(profile_agy.actions, AgentSessionActions::default());

    // cc-switch profile conversation is refused even if mutated directly.
    let err = service
        .mutate(
            &snap.generation,
            &profile_agy.key,
            AgentSessionAction::Delete,
            None,
        )
        .unwrap_err();
    assert_eq!(
        err.code,
        CustomErrorCode::AgentSessionActionUnsupported.as_str()
    );

    // Delete OpenCode session
    let after_opencode = service
        .mutate(
            &snap.generation,
            &opencode.key,
            AgentSessionAction::Delete,
            None,
        )
        .unwrap();
    assert_eq!(after_opencode.snapshot.total, 2);

    // Delete default Antigravity session
    let page2 = service
        .query(query(&after_opencode.snapshot, ""), &cancel)
        .unwrap();
    let default_agy_2 = page2
        .items
        .iter()
        .find(|item| item.session_id.as_deref() == Some("conv-default"))
        .unwrap();
    let after_agy = service
        .mutate(
            &after_opencode.snapshot.generation,
            &default_agy_2.key,
            AgentSessionAction::Delete,
            None,
        )
        .unwrap();
    assert_eq!(after_agy.snapshot.total, 1);

    let recorded = fs::read_to_string(&calls).unwrap();
    let lines: Vec<_> = recorded.lines().collect();
    assert_eq!(
        lines,
        vec![
            "opencode session delete ses_abc123",
            "agy conversations clean --yes conv-default",
        ]
    );
}

#[test]
fn cli_failure_timeout_stale_generation_and_diagnostics_are_handled() {
    let fixture = Fixture::new();
    let id = "019a20cb-2bff-7922-8e21-843bb7cc7478";
    write_codex_session(
        &fixture,
        &format!(".codex/sessions/2026/12/18/rollout-{id}.jsonl"),
        id,
        "failure test",
    );

    let bin = fixture.0.join("bin");
    write_script(
        &bin,
        "codex",
        r#"
case "${1:-}" in
  --help)
    printf '  archive  a\n  unarchive  u\n  delete  d\n'
    exit 0
    ;;
  delete)
    if [ "${2:-}" = "--help" ]; then
      echo "  --force"
      exit 0
    fi
    echo "boom from stderr" >&2
    exit 1
    ;;
  archive)
    exec sleep 5
    ;;
esac
exit 2
"#,
    );

    let service = AgentSessionService::new(fixture.0.clone())
        .with_cli_search_dirs(vec![bin], Duration::from_millis(200));
    let cancel = AtomicBool::new(false);
    let diagnostics = Diagnostics::default();
    let snap = service.snapshot(false, &cancel).unwrap();
    let item = &service.query(query(&snap, ""), &cancel).unwrap().items[0];

    // Stale generation fails fast
    let stale = service
        .mutate("wrong-gen", &item.key, AgentSessionAction::Delete, None)
        .unwrap_err();
    assert_eq!(stale.code, CustomErrorCode::AgentSessionChanged.as_str());

    // Busy scan_gate rejects mutation
    let _guard = service.scan_gate.lock();
    let busy = service
        .mutate(
            &snap.generation,
            &item.key,
            AgentSessionAction::Delete,
            None,
        )
        .unwrap_err();
    assert_eq!(busy.code, CustomErrorCode::AgentSessionBusy.as_str());
    drop(_guard);

    // Non-zero exit fails and records diagnostic command output
    let failed = service
        .mutate(
            &snap.generation,
            &item.key,
            AgentSessionAction::Delete,
            Some(&diagnostics),
        )
        .unwrap_err();
    assert_eq!(
        failed.code,
        CustomErrorCode::AgentSessionActionFailed.as_str()
    );
    let diag = diagnostics.snapshot(0).operations.unwrap();
    assert_eq!(diag.len(), 1);
    assert_eq!(diag[0].source, "agent_sessions");
    assert_eq!(diag[0].action, "session.delete");
    assert_eq!(diag[0].status, DiagnosticStatus::Failed);
    match &diag[0].details[0] {
        DiagnosticDetail::Command {
            stderr,
            exit_status,
            ..
        } => {
            assert!(stderr.text.contains("boom from stderr"));
            assert_eq!(*exit_status, Some(1));
        }
        other => panic!("unexpected diagnostic detail: {other:?}"),
    }

    // Timeout kills child process and returns timeout error
    let timed_out = service
        .mutate(
            &snap.generation,
            &item.key,
            AgentSessionAction::Archive,
            Some(&diagnostics),
        )
        .unwrap_err();
    assert_eq!(
        timed_out.code,
        CustomErrorCode::AgentSessionActionTimeout.as_str()
    );
}

#[test]
fn flag_like_opencode_session_id_is_rejected() {
    let fixture = Fixture::new();
    write_opencode_db(&fixture, "--all");
    let bin = fixture.0.join("bin");
    write_script(
        &bin,
        "opencode",
        r#"
if [ "${1:-}" = "session" ] && [ "${2:-}" = "--help" ]; then
  echo "  delete    Delete a session"
  exit 0
fi
exit 0
"#,
    );
    let service = AgentSessionService::new(fixture.0.clone())
        .with_cli_search_dirs(vec![bin], Duration::from_secs(5));
    let cancel = AtomicBool::new(false);
    let snap = service.snapshot(false, &cancel).unwrap();
    let item = &service.query(query(&snap, ""), &cancel).unwrap().items[0];
    assert_eq!(item.actions, AgentSessionActions::default());
    let err = service
        .mutate(
            &snap.generation,
            &item.key,
            AgentSessionAction::Delete,
            None,
        )
        .unwrap_err();
    assert_eq!(
        err.code,
        CustomErrorCode::AgentSessionActionUnsupported.as_str()
    );
}
