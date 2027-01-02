use std::sync::Arc;

use crate::{
    core::execution::Executor,
    error::AppResult,
    modules::{
        mcp::registry::Registry,
        poetry::{self, sync::PoetryLibrary},
        todo::mcp::{self, TodoContext},
        translation::{self, TranslationService},
    },
};

pub(crate) fn build(
    todo: Arc<TodoContext>,
    poetry: Arc<PoetryLibrary>,
    translation: Arc<TranslationService>,
    executor: Executor,
) -> AppResult<Registry> {
    Registry::new(vec![
        mcp::registration(todo)?,
        poetry::mcp::registration(poetry, executor.clone())?,
        translation::mcp::registration(translation, executor)?,
    ])
}
