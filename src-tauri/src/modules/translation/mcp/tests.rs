use std::{
    collections::BTreeMap,
    sync::{atomic::Ordering, Arc},
};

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
        translation::TranslationService,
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
    service: Arc<TranslationService>,
    registry: Registry,
}

impl Fixture {
    fn new() -> Self {
        let root =
            std::env::temp_dir().join(format!("mftp-translation-mcp-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).unwrap();
        let operations = Arc::new(Operations::default());
        let service = Arc::new(TranslationService::new(root.clone(), operations.clone()));
        let executor = Executor::new(Arc::new(NoLog), operations);
        let registry =
            Registry::new(vec![super::registration(service.clone(), executor).unwrap()]).unwrap();
        Self {
            root,
            service,
            registry,
        }
    }
}

impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.root);
    }
}

fn caller() -> Caller {
    Caller::new(
        "translate-client".into(),
        BTreeMap::from([(
            "translation".into(),
            ModuleGrant {
                read: true,
                write: false,
                delete: false,
            },
        )]),
    )
}

async fn error(registry: &Registry, input: Value) -> AppError {
    let result = registry
        .call(caller(), "translation_translate", input)
        .await
        .unwrap();
    assert_eq!(result.is_error, Some(true), "{result:?}");
    serde_json::from_value(result.structured_content.unwrap()["error"].clone()).unwrap()
}

#[tokio::test]
async fn validation_and_missing_models_never_download_or_write_history() {
    let fixture = Fixture::new();
    let base = json!({
        "text": "你好",
        "sourceLanguage": "zh-CN",
        "targetLanguage": "en"
    });
    for (key, value, code) in [
        ("text", json!(""), "translation:input_invalid"),
        (
            "text",
            json!("x".repeat(32_769)),
            "translation:input_invalid",
        ),
        ("sourceLanguage", json!("auto"), "translation:input_invalid"),
        ("targetLanguage", json!("xx"), "translation:input_invalid"),
        ("modelId", json!("unknown"), "translation:model_unknown"),
        (
            "modelId",
            json!("hy-mt2-1.8b-q4-k-m"),
            "translation:not_installed",
        ),
        ("modelId", json!(null), "translation:not_installed"),
    ] {
        let mut input = base.clone();
        input[key] = value;
        let failure = error(&fixture.registry, input).await;
        assert_eq!(failure.code, code, "{key}");
    }
    assert!(std::fs::read_dir(&fixture.root).unwrap().next().is_none());
    let tools = fixture.registry.list(&caller());
    assert_eq!(tools.len(), 1);
    assert_eq!(
        tools[0].annotations.as_ref().unwrap().read_only_hint,
        Some(true)
    );
}

#[test]
fn lifecycle_cancels_only_mcp_owned_translation_workers() {
    let fixture = Fixture::new();
    let registration = super::registration(
        fixture.service.clone(),
        Executor::new(Arc::new(NoLog), Arc::new(Operations::default())),
    )
    .unwrap();
    let lifecycle = registration.lifecycle.as_ref().unwrap();
    let model = "hy-mt2-1.8b-q4-k-m";

    let mcp_worker = fixture
        .service
        .begin(
            "mcp:translate-client".into(),
            uuid::Uuid::new_v4().to_string(),
            model,
        )
        .unwrap();
    assert!(lifecycle.busy().unwrap());
    lifecycle.cancel_subject("other-client");
    assert!(!mcp_worker.cancel.load(Ordering::Acquire));
    lifecycle.cancel_subject("translate-client");
    assert!(mcp_worker.cancel.load(Ordering::Acquire));
    drop(mcp_worker);
    assert!(!lifecycle.busy().unwrap());

    let main_worker = fixture
        .service
        .begin("main".into(), uuid::Uuid::new_v4().to_string(), model)
        .unwrap();
    assert!(!lifecycle.busy().unwrap());
    lifecycle.cancel_all();
    assert!(!main_worker.cancel.load(Ordering::Acquire));
    drop(main_worker);

    let second = fixture
        .service
        .begin(
            "mcp:translate-client".into(),
            uuid::Uuid::new_v4().to_string(),
            model,
        )
        .unwrap();
    lifecycle.cancel_all();
    assert!(second.cancel.load(Ordering::Acquire));
    lifecycle.shutdown().unwrap();
    assert!(second.cancel.load(Ordering::Acquire));
}
