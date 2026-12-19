use super::{direction, model::TranslationRequest, preferences};
use rusqlite::Connection;

fn database() -> Connection {
    let conn = Connection::open_in_memory().unwrap();
    conn.execute(
        "CREATE TABLE app_meta(key TEXT PRIMARY KEY,value TEXT NOT NULL)",
        [],
    )
    .unwrap();
    conn
}

fn request(text: &str) -> TranslationRequest {
    TranslationRequest {
        selection_id: None,
        request_id: uuid::Uuid::new_v4().to_string(),
        model_id: "test".into(),
        text: text.into(),
        source_language: "auto".into(),
        target_language: "auto".into(),
    }
}

#[test]
fn default_and_overridden_directions() {
    let mut conn = database();
    preferences::init(&mut conn).unwrap();
    let (mut prefs, _) = preferences::read(&conn).unwrap();
    for (text, source, target) in [
        ("连接超时", "zh-CN", "en"),
        ("連線逾時", "zh-CN", "en"),
        ("file", "en", "zh-CN"),
        ("connection timed out", "en", "zh-CN"),
        ("请重启 SSH 服务", "zh-CN", "en"),
        ("Open the 设置 tab", "en", "zh-CN"),
        ("こんにちは", "ja", "zh-CN"),
        ("123", "auto", "zh-CN"),
    ] {
        let mut req = request(text);
        direction::resolve(&mut req, &prefs);
        assert_eq!(
            (req.source_language.as_str(), req.target_language.as_str()),
            (source, target),
            "{text}"
        );
    }
    prefs.english_target = "de".into();
    let mut req = request("hello");
    direction::resolve(&mut req, &prefs);
    assert_eq!(req.target_language, "de");
    req.target_language = "fr".into();
    direction::resolve(&mut req, &prefs);
    assert_eq!(req.target_language, "fr");
}

#[test]
fn history_migration_is_idempotent_and_search_matches_either_side() {
    let mut conn = database();
    preferences::init(&mut conn).unwrap();
    let req = request("Connection timed out");
    let (_, generation) = preferences::read(&conn).unwrap();
    preferences::record(&conn, generation, &req, "连接超时", false).unwrap();
    preferences::init(&mut conn).unwrap();
    preferences::record(&conn, generation, &req, "duplicate", true).unwrap();
    for (search, count) in [("", 1), ("TIME", 1), ("超时", 1), ("%", 0)] {
        assert_eq!(preferences::page(&conn, search, 0).unwrap().len(), count);
    }
}

#[test]
fn history_v2_distinguishes_selection_and_preserves_unlabeled_records() {
    let mut conn = database();
    conn.execute_batch(
        "INSERT INTO app_meta VALUES('translation_schema_version','1');
        CREATE TABLE translation_history (
            id TEXT PRIMARY KEY, created INTEGER NOT NULL, source TEXT NOT NULL,
            target TEXT NOT NULL, original TEXT NOT NULL, translated TEXT NOT NULL);
        INSERT INTO translation_history VALUES('legacy',0,'en','zh-CN','legacy','旧记录');",
    )
    .unwrap();
    preferences::init(&mut conn).unwrap();
    let (_, generation) = preferences::read(&conn).unwrap();
    preferences::record(&conn, generation, &request("app"), "应用内", false).unwrap();
    preferences::record(&conn, generation, &request("selection"), "划词", true).unwrap();
    preferences::init(&mut conn).unwrap();
    for (search, from_selection) in [("legacy", false), ("app", false), ("selection", true)] {
        let rows = preferences::page(&conn, search, 0).unwrap();
        assert_eq!(rows.len(), 1);
        assert_eq!(
            rows[0].model_id.as_deref(),
            (search != "legacy").then_some("test")
        );
        assert_eq!(rows[0].from_selection, from_selection, "{search}");
    }
}

#[test]
fn clearing_or_disabling_history_discards_late_results() {
    let mut conn = database();
    preferences::init(&mut conn).unwrap();
    let (mut prefs, old) = preferences::read(&conn).unwrap();
    let req = request("hello");
    preferences::clear(&mut conn).unwrap();
    preferences::record(&conn, old, &req, "late", false).unwrap();
    let (_, before_toggle) = preferences::read(&conn).unwrap();
    prefs.save_history = false;
    preferences::save(&conn, &prefs).unwrap();
    let (_, disabled) = preferences::read(&conn).unwrap();
    preferences::record(&conn, disabled, &req, "disabled", false).unwrap();
    prefs.save_history = true;
    preferences::save(&conn, &prefs).unwrap();
    preferences::record(&conn, before_toggle, &req, "late", false).unwrap();
    assert!(preferences::page(&conn, "", 0).unwrap().is_empty());
    let (_, current) = preferences::read(&conn).unwrap();
    preferences::record(&conn, current, &req, "new", false).unwrap();
    assert_eq!(
        preferences::page(&conn, "", 0).unwrap()[0].translated,
        "new"
    );
}
