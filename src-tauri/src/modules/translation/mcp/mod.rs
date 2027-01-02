mod model;

use std::sync::Arc;

use rmcp::schemars::JsonSchema;
use serde::{de::DeserializeOwned, Serialize};

use super::{
    catalog, device::Device, files, model::TranslationRequest, service::TranslationService,
};
use crate::{
    core::execution::Executor,
    error::{AppError, AppResult, CustomErrorCode},
    modules::mcp::{
        access::{Caller, Permission},
        registry::{tool, ModuleLifecycle, ModuleRegistration, RegisteredTool},
    },
};
use model::*;

const OWNER_PREFIX: &str = "mcp:";
const MAX_TEXT_BYTES: usize = 32_768;
const LANGUAGES: &[&str] = &["zh-CN", "en", "ja", "ko", "fr", "de", "es"];

fn owner_for(subject: &str) -> String {
    format!("{OWNER_PREFIX}{subject}")
}

struct TranslationContext {
    service: Arc<TranslationService>,
    executor: Executor,
}

impl ModuleLifecycle for TranslationContext {
    fn close_subject(&self, subject: &str) -> AppResult<()> {
        self.service.cancel_owner(&owner_for(subject));
        Ok(())
    }
    fn cancel_subject(&self, subject: &str) {
        self.service.cancel_owner(&owner_for(subject));
    }
    fn cancel_all(&self) {
        self.service.cancel_prefix(OWNER_PREFIX);
    }
    fn shutdown(&self) -> AppResult<()> {
        self.service.cancel_prefix(OWNER_PREFIX);
        Ok(())
    }
    fn busy(&self) -> AppResult<bool> {
        Ok(self.service.is_owner_active(OWNER_PREFIX))
    }
}

impl TranslationContext {
    fn translate(&self, caller: &Caller, input: TranslateInput) -> AppResult<TranslateOutput> {
        if input.text.trim().is_empty()
            || input.text.len() > MAX_TEXT_BYTES
            || input.text.contains('\0')
        {
            return Err(AppError::custom(CustomErrorCode::TranslationInputInvalid));
        }
        for language in [&input.source_language, &input.target_language] {
            if !LANGUAGES.contains(&language.as_str()) {
                return Err(AppError::custom(CustomErrorCode::TranslationInputInvalid));
            }
        }
        let device = Device::detect(&self.service.root);
        let model_id = match input.model_id {
            Some(id) => {
                let model = catalog::find(&id)?;
                device.require(model)?;
                let path = files::model_path(&self.service.root, model);
                if files::size(&path)?.is_none() {
                    return Err(AppError::custom(CustomErrorCode::TranslationNotInstalled));
                }
                id
            }
            None => {
                let selected = self.service.snapshot_for(device)?.selected_id;
                if selected.is_empty() {
                    return Err(AppError::custom(CustomErrorCode::TranslationNotInstalled));
                }
                selected
            }
        };
        let request = TranslationRequest {
            selection_id: None,
            request_id: uuid::Uuid::new_v4().to_string(),
            model_id,
            text: input.text,
            source_language: input.source_language,
            target_language: input.target_language,
        };
        let worker = self.service.begin(
            owner_for(caller.subject()),
            request.request_id.clone(),
            &request.model_id,
        )?;
        // Revocation can race model validation before this worker was registered.
        if caller.cancelled() {
            return Err(AppError::custom(CustomErrorCode::McpUnauthorized));
        }
        let text = self
            .service
            .generate_installed(&worker, &request, |_| Ok(()))?;
        files::cancelled(&worker.cancel)?;
        Ok(TranslateOutput {
            text,
            source_language: request.source_language,
            target_language: request.target_language,
            model_id: request.model_id,
        })
    }
}

fn register<I, O>(
    context: &Arc<TranslationContext>,
    name: &'static str,
    description: &'static str,
    operation: impl Fn(&TranslationContext, Caller, I) -> AppResult<O> + Send + Sync + 'static,
) -> AppResult<RegisteredTool>
where
    I: DeserializeOwned + JsonSchema + Send + 'static,
    O: Serialize + JsonSchema + Send + 'static,
{
    let context = context.clone();
    let operation = Arc::new(operation);
    tool(name, description, Permission::Read, move |caller, input| {
        let context = context.clone();
        let operation = operation.clone();
        async move {
            let executor = context.executor.clone();
            executor
                .blocking_unlogged(move || {
                    caller
                        .clone()
                        .execute(|| operation(&context, caller, input))
                })
                .await
        }
    })
}

pub(crate) fn registration(
    service: Arc<TranslationService>,
    executor: Executor,
) -> AppResult<ModuleRegistration> {
    let context = Arc::new(TranslationContext { service, executor });
    let tools = vec![register(
        &context,
        "translation_translate",
        "Translate explicit text between explicit supported languages using an installed local model. Does not write translation history, download models or call external services. Optional modelId must be an installed local model. Never retry uncertain failures.",
        |context, caller, input: TranslateInput| context.translate(&caller, input),
    )?];
    Ok(ModuleRegistration {
        id: "translation",
        title: "离线翻译",
        tools,
        lifecycle: Some(context),
    })
}

#[cfg(test)]
mod tests;
