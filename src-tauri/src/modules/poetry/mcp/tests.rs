use std::{collections::BTreeMap, sync::Arc};

use serde_json::{json, Value};

use crate::{
    core::{
        activity::{ActivitySink, OperationContext},
        execution::Executor,
        operations::Operations,
    },
    error::{AppError, AppResult},
    modules::{
        mcp::{
            access::{Caller, ModuleGrant},
            registry::Registry,
        },
        poetry::{
            adapter::ParsedPoem,
            db::META_BODY_INDEX_ENABLED,
            model::{PoetryScript, PoetryTier},
            sync::PoetryLibrary,
        },
    },
};

struct NoLog;

impl ActivitySink for NoLog {
    fn record(&self, _: &OperationContext, _: Option<&AppError>) -> AppResult<()> {
        Ok(())
    }
}

struct Fixture {
    root: std::path::PathBuf,
    library: Arc<PoetryLibrary>,
    registry: Registry,
}

impl Fixture {
    fn new() -> Self {
        let root = std::env::temp_dir().join(format!("mftp-poetry-mcp-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).unwrap();
        let operations = Arc::new(Operations::default());
        let library = Arc::new(PoetryLibrary::with_diagnostics(
            root.clone(),
            operations.clone(),
            Arc::new(crate::core::diagnostics::Diagnostics::default()),
        ));
        let executor = Executor::new(Arc::new(NoLog), operations);
        let registry =
            Registry::new(vec![super::registration(library.clone(), executor).unwrap()]).unwrap();
        Self {
            root,
            library,
            registry,
        }
    }

    fn seed(&self) {
        let writer = self.library.db().open_writer().unwrap();
        writer
            .upsert_collection(
                "shijing",
                "诗经",
                "先秦",
                PoetryScript::Simplified,
                PoetryTier::Recommended,
                "sha-test",
            )
            .unwrap();
        writer
            .insert_poem(
                "shijing",
                "先秦",
                &ParsedPoem {
                    title: "關雎".into(),
                    author: "佚名".into(),
                    rhythmic: String::new(),
                    chapter: "国风".into(),
                    paragraphs: vec!["关关雎鸠，在河之洲。".into(), "窈窕淑女，君子好逑。".into()],
                    notes: vec!["毛传：关关，和声也。".into()],
                    strains: vec!["平平平仄".into()],
                },
                false,
            )
            .unwrap();
        writer.finalize_counts("shijing").unwrap();
        writer.commit().unwrap();
    }
}

impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.root);
    }
}

fn caller(read: bool) -> Caller {
    Caller::new(
        "poetry-client".into(),
        BTreeMap::from([(
            "poetry".into(),
            ModuleGrant {
                read,
                write: false,
                delete: false,
            },
        )]),
    )
}

async fn call(registry: &Registry, name: &str, input: Value) -> AppResult<Value> {
    let result = registry
        .call(caller(true), name, input)
        .await
        .map_err(|error| AppError::external("test:protocol", error.to_string()))?;
    if result.is_error == Some(true) {
        let error = result.structured_content.unwrap()["error"].clone();
        return Err(serde_json::from_value(error).unwrap());
    }
    Ok(result.structured_content.unwrap())
}

#[tokio::test]
async fn missing_library_returns_empty_search_without_creating_database() {
    let fixture = Fixture::new();
    let db = fixture.library.db();
    assert!(!db.exists());
    let output = call(&fixture.registry, "poetry_search", json!({"query":"关雎"}))
        .await
        .unwrap();
    assert_eq!(output["items"].as_array().unwrap().len(), 0);
    assert_eq!(output["hasMore"], false);
    assert_eq!(output["bodyIndexed"], false);
    assert!(!db.exists());
    let error = call(&fixture.registry, "poetry_get", json!({"uid":"missing"}))
        .await
        .unwrap_err();
    assert_eq!(error.code, "poetry:poem_not_found");
    assert!(!db.exists());
}

#[tokio::test]
async fn search_and_detail_use_installed_library_without_building_index() {
    let fixture = Fixture::new();
    fixture.seed();
    let db = fixture.library.db();
    assert_eq!(db.meta_get(META_BODY_INDEX_ENABLED).unwrap(), None);
    let output = call(
        &fixture.registry,
        "poetry_search",
        json!({"query":"关雎","scope":"title"}),
    )
    .await
    .unwrap();
    assert_eq!(output["bodyIndexed"], false);
    assert_eq!(output["hasMore"], false);
    let items = output["items"].as_array().unwrap();
    assert_eq!(items.len(), 1);
    assert_eq!(items[0]["title"], "關雎");
    assert_eq!(items[0]["collectionName"], "诗经");
    assert_eq!(items[0]["author"], "佚名");
    let uid = items[0]["uid"].as_str().unwrap().to_owned();
    let body = call(
        &fixture.registry,
        "poetry_search",
        json!({"query":"窈窕","scope":"body"}),
    )
    .await
    .unwrap();
    assert_eq!(body["items"].as_array().unwrap().len(), 1);
    let detail = call(&fixture.registry, "poetry_get", json!({"uid":uid}))
        .await
        .unwrap();
    assert_eq!(detail["title"], "關雎");
    assert_eq!(detail["body"].as_array().unwrap().len(), 2);
    assert_eq!(detail["notes"][0], "毛传：关关，和声也。");
    assert_eq!(detail["strains"][0], "平平平仄");
    assert!(detail.get("annotation").is_none());
    assert_eq!(db.meta_get(META_BODY_INDEX_ENABLED).unwrap(), None);
    let conn = db.open().unwrap();
    let indexed: i64 = conn
        .query_row("SELECT COUNT(*) FROM poems_body_fts", [], |row| row.get(0))
        .unwrap();
    assert_eq!(indexed, 0);
}

#[tokio::test]
async fn all_scope_paginates_unique_poems_with_and_without_body_index() {
    let fixture = Fixture::new();
    let db = fixture.library.db();
    let writer = db.open_writer().unwrap();
    writer
        .upsert_collection(
            "test",
            "测试合集",
            "先秦",
            PoetryScript::Simplified,
            PoetryTier::Recommended,
            "sha-test",
        )
        .unwrap();
    for (title, author, body) in [
        ("明月", "明月", "明月"),
        ("长夜", "明月", "夜深"),
        ("晚风", "佚名", "明月"),
    ] {
        writer
            .insert_poem(
                "test",
                "先秦",
                &ParsedPoem {
                    title: title.into(),
                    author: author.into(),
                    rhythmic: String::new(),
                    chapter: String::new(),
                    paragraphs: vec![body.into()],
                    notes: Vec::new(),
                    strains: Vec::new(),
                },
                false,
            )
            .unwrap();
    }
    writer.finalize_counts("test").unwrap();
    writer.commit().unwrap();

    for indexed in [false, true] {
        if indexed {
            db.rebuild_body_index(true, |_, _| {}).unwrap();
        }
        for (offset, title) in ["明月", "长夜", "晚风"].into_iter().enumerate() {
            let result = call(
                &fixture.registry,
                "poetry_search",
                json!({"query":"明月", "collectionIds":["test"], "limit":1, "offset":offset}),
            )
            .await
            .unwrap();
            assert_eq!(result["items"].as_array().unwrap().len(), 1);
            assert_eq!(result["items"][0]["title"], title);
            assert_eq!(result["hasMore"], offset < 2);
            assert_eq!(result["bodyIndexed"], indexed);
        }
        let empty = call(
            &fixture.registry,
            "poetry_search",
            json!({"query":"明月", "limit":1, "offset":3}),
        )
        .await
        .unwrap();
        assert_eq!(empty["items"], json!([]));
        assert_eq!(empty["hasMore"], false);
    }
}

#[tokio::test]
async fn queries_are_bounded_and_read_only() {
    let fixture = Fixture::new();
    fixture.seed();
    for (name, input) in [
        ("poetry_search", json!({"query":"x","limit":51})),
        ("poetry_search", json!({"query":"x","limit":0})),
        ("poetry_search", json!({"query":"x","offset":10001})),
        ("poetry_search", json!({"query":"x".repeat(201)})),
        (
            "poetry_search",
            json!({"query":"x","collectionIds":vec!["shijing";21]}),
        ),
        ("poetry_get", json!({"uid":""})),
    ] {
        let error = call(&fixture.registry, name, input).await.unwrap_err();
        assert_eq!(error.code, "poetry:query_invalid", "{name}");
    }
    let listed = fixture.registry.list(&caller(true));
    assert_eq!(listed.len(), 2);
    assert!(listed
        .iter()
        .all(|tool| tool.annotations.as_ref().unwrap().read_only_hint == Some(true)));
    let denied = fixture
        .registry
        .call(caller(false), "poetry_search", json!({"query":"关雎"}))
        .await;
    assert!(denied.is_err());
}
