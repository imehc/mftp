use std::sync::atomic::AtomicBool;

use rusqlite::{params, Connection};
use serde_json::{json, Value};

use super::super::{
    database,
    model::{AgentSessionMessage, SessionAgent, SessionRole},
    transcript::Transcript,
};

const CREATED: i64 = 1_790_000_000_000;
const UPDATED: i64 = CREATED + 10_000;

fn opencode_with_parts() -> Connection {
    let connection = Connection::open_in_memory().unwrap();
    connection
        .execute_batch(
            "CREATE TABLE session_v2(id TEXT PRIMARY KEY,title TEXT,directory TEXT,model TEXT,time_created INTEGER,time_updated INTEGER,time_archived INTEGER);
             CREATE TABLE session_message(id TEXT,session_id TEXT,type TEXT,seq INTEGER,data TEXT,time_created INTEGER);
             CREATE TABLE session_part(message_id TEXT NOT NULL,session_id TEXT NOT NULL,ordinal INTEGER NOT NULL,type TEXT NOT NULL,call_id TEXT,time_created INTEGER NOT NULL,time_updated INTEGER NOT NULL,data TEXT NOT NULL);",
        )
        .unwrap();
    connection
        .execute(
            "INSERT INTO session_v2 VALUES('native-id','Native session','/fixture/project',?1,?2,?3,NULL)",
            params![json!({"id":"session-model"}).to_string(), CREATED, UPDATED],
        )
        .unwrap();
    connection
}

fn insert_message(connection: &Connection, sequence: i64, role: &str, value: Value) {
    connection
        .execute(
            "INSERT INTO session_message VALUES(?1,'native-id',?2,?3,?4,?5)",
            params![
                format!("message-{sequence}"),
                role,
                sequence,
                value.to_string(),
                CREATED - 1_000 + sequence
            ],
        )
        .unwrap();
}

fn read(connection: &Connection, id: &str) -> (Transcript, Vec<AgentSessionMessage>) {
    let mut messages = Vec::new();
    let result = database::visit(
        connection,
        SessionAgent::Opencode,
        id,
        &AtomicBool::new(false),
        |message, _| {
            messages.push(message);
            Ok(())
        },
    )
    .unwrap();
    (result, messages)
}

#[test]
fn reads_assistant_reasoning_tool_and_text_from_session_part() {
    let connection = opencode_with_parts();
    insert_message(&connection, 1, "user", json!({"text":"Check status"}));
    insert_message(
        &connection,
        2,
        "assistant",
        json!({"model":{"id":"part-model"},"content":[]}),
    );
    let insert = "INSERT INTO session_part VALUES('message-2','native-id',?1,?2,?3,?4,?4,?5)";
    connection
        .execute(
            insert,
            params![
                2,
                "text",
                Option::<&str>::None,
                CREATED + 20,
                json!({"type":"text","text":"All checks passed"}).to_string()
            ],
        )
        .unwrap();
    connection
        .execute(
            insert,
            params![
                0,
                "reasoning",
                Option::<&str>::None,
                CREATED + 10,
                json!({"type":"reasoning","text":"Inspecting repo"}).to_string()
            ],
        )
        .unwrap();
    connection
        .execute(
            insert,
            params![
                1,
                "tool",
                Some("call-1"),
                CREATED + 15,
                json!({"type":"tool","name":"shell","state":{"status":"completed","input":{"command":"git status"},"content":[{"type":"text","text":"clean tree"}]}}).to_string()
            ],
        )
        .unwrap();
    let (result, messages) = read(&connection, "native-id");
    let roles: Vec<_> = messages.iter().map(|m| m.role).collect();
    assert_eq!(
        (
            result.complete,
            result.count,
            result.total,
            roles,
            messages[1].model.as_deref(),
            messages[2].text.contains("git status") && messages[2].text.contains("clean tree"),
            messages[3].text.as_str()
        ),
        (
            true,
            2,
            4,
            vec![
                SessionRole::User,
                SessionRole::Thinking,
                SessionRole::Tool,
                SessionRole::Assistant
            ],
            Some("part-model"),
            true,
            "All checks passed"
        )
    );
}

#[test]
fn handles_mixed_inline_and_corrupt_session_parts() {
    let connection = opencode_with_parts();
    insert_message(
        &connection,
        1,
        "assistant",
        json!({"model":{"id":"legacy"},"content":[{"type":"text","text":"Inline reply"}]}),
    );
    insert_message(
        &connection,
        2,
        "assistant",
        json!({"model":{"id":"modern"},"content":[]}),
    );
    connection
        .execute(
            "INSERT INTO session_part VALUES('message-2','native-id',0,'tool','c1',?1,?1,'{broken')",
            [CREATED + 1],
        )
        .unwrap();
    connection
        .execute(
            "INSERT INTO session_part VALUES('message-2','native-id',1,'tool','c2',?1,?1,?2)",
            params![
                CREATED + 2,
                json!({"type":"tool","name":"edit","state":{"status":"error","input":{"path":"a.rs"},"error":{"type":"ToolError","message":"Edit failed"}}}).to_string()
            ],
        )
        .unwrap();
    let (result, messages) = read(&connection, "native-id");
    assert_eq!(
        (
            result.complete,
            result.count,
            messages.len(),
            messages[0].text.as_str(),
            messages[1].role,
            messages[1].text.contains("Edit failed")
        ),
        (false, 2, 2, "Inline reply", SessionRole::Tool, true)
    );
}
