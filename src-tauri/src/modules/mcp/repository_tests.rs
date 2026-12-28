use super::repository::{init, Repository, DEFAULT_PORT};
use crate::storage::Storage;
use rusqlite::Connection;

fn database() -> Connection {
    let mut connection = Connection::open_in_memory().unwrap();
    connection
        .execute_batch("CREATE TABLE app_meta(key TEXT PRIMARY KEY,value TEXT NOT NULL)")
        .unwrap();
    init(&mut connection).unwrap();
    connection
}

fn port(connection: &Connection) -> u16 {
    connection
        .query_row("SELECT port FROM mcp_settings WHERE id=1", [], |row| {
            row.get(0)
        })
        .unwrap()
}

fn enabled(connection: &Connection) -> Vec<String> {
    let mut statement = connection
        .prepare("SELECT module_id FROM mcp_enabled_modules ORDER BY module_id")
        .unwrap();
    statement
        .query_map([], |row| row.get(0))
        .unwrap()
        .collect::<Result<Vec<_>, _>>()
        .unwrap()
}

#[test]
fn fresh_database_uses_new_default_port_and_only_opens_existing_modules() {
    let connection = database();
    assert_eq!(port(&connection), DEFAULT_PORT);
    assert_eq!(enabled(&connection), vec!["todo"]);
}

#[test]
fn old_default_is_migrated_once_without_removing_credentials() {
    let mut connection = database();
    connection.execute_batch("UPDATE app_meta SET value='1' WHERE key='mcp_schema_version'; UPDATE mcp_settings SET port=1489; INSERT INTO mcp_credentials VALUES('client','test','digest','{}',1)").unwrap();
    init(&mut connection).unwrap();
    assert_eq!(port(&connection), DEFAULT_PORT);
    let count: u32 = connection
        .query_row("SELECT COUNT(*) FROM mcp_credentials", [], |row| row.get(0))
        .unwrap();
    assert_eq!(count, 1);
    connection
        .execute("UPDATE mcp_settings SET port=1489", [])
        .unwrap();
    init(&mut connection).unwrap();
    assert_eq!(port(&connection), 1489);
}

#[test]
fn custom_port_is_preserved_during_migration() {
    let mut connection = database();
    connection.execute_batch("UPDATE app_meta SET value='1' WHERE key='mcp_schema_version'; UPDATE mcp_settings SET port=6022").unwrap();
    init(&mut connection).unwrap();
    assert_eq!(port(&connection), 6022);
}

#[test]
fn wildcard_grants_freeze_to_legacy_modules_and_keep_explicit_grants() {
    let mut connection = database();
    connection
        .execute_batch(
            "UPDATE app_meta SET value='2' WHERE key='mcp_schema_version';
             DELETE FROM mcp_enabled_modules;
             INSERT INTO mcp_credentials VALUES('global','all','digest-global','{\"*\":{\"read\":true,\"write\":true,\"delete\":false}}',1);
             INSERT INTO mcp_credentials VALUES('explicit','todo','digest-explicit','{\"todo\":{\"read\":true,\"write\":false,\"delete\":false}}',2);",
        )
        .unwrap();
    init(&mut connection).unwrap();
    assert_eq!(enabled(&connection), vec!["todo"]);
    let grants = |connection: &Connection, id: &str| -> String {
        connection
            .query_row(
                "SELECT grants FROM mcp_credentials WHERE id=?1",
                [id],
                |row| row.get(0),
            )
            .unwrap()
    };
    let global: serde_json::Value = serde_json::from_str(&grants(&connection, "global")).unwrap();
    assert_eq!(
        global,
        serde_json::json!({"todo":{"read":true,"write":true,"delete":false}})
    );
    let explicit: serde_json::Value =
        serde_json::from_str(&grants(&connection, "explicit")).unwrap();
    assert_eq!(
        explicit,
        serde_json::json!({"todo":{"read":true,"write":false,"delete":false}})
    );
    connection
        .execute(
            "UPDATE mcp_credentials SET grants=?2 WHERE id=?1",
            [
                "global",
                r#"{"todo":{"read":true,"write":true,"delete":true}}"#,
            ],
        )
        .unwrap();
    init(&mut connection).unwrap();
    assert_eq!(
        grants(&connection, "global"),
        r#"{"todo":{"read":true,"write":true,"delete":true}}"#
    );
}

#[test]
fn repository_scope_toggles_are_idempotent() {
    let root = std::env::temp_dir().join(format!("mftp-mcp-scope-{}", uuid::Uuid::new_v4()));
    let storage = Storage::new(root.clone()).unwrap();
    let repository = Repository(storage);
    assert_eq!(repository.enabled_modules().unwrap(), vec!["todo"]);
    repository.set_module_enabled("poetry", true).unwrap();
    repository.set_module_enabled("poetry", true).unwrap();
    assert_eq!(
        repository.enabled_modules().unwrap(),
        vec!["poetry", "todo"]
    );
    repository.set_module_enabled("todo", false).unwrap();
    repository.set_module_enabled("todo", false).unwrap();
    assert_eq!(repository.enabled_modules().unwrap(), vec!["poetry"]);
    std::fs::remove_dir_all(root).unwrap();
}
