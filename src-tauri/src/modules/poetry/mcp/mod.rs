mod model;

use std::sync::Arc;

use rmcp::schemars::JsonSchema;
use serde::{de::DeserializeOwned, Serialize};

use super::model::{PoemSummary, PoetrySearchRequest, PoetrySearchResult, PoetrySearchScope};
use super::sync::PoetryLibrary;
use crate::{
    core::execution::Executor,
    error::{AppError, AppResult, CustomErrorCode},
    modules::mcp::{
        access::{Caller, Permission},
        registry::{tool, ModuleRegistration, RegisteredTool},
    },
};
use model::*;

const MAX_QUERY_CHARS: usize = 200;
const MAX_UID_CHARS: usize = 128;
const MAX_COLLECTION_IDS: usize = 20;
const MAX_COLLECTION_ID_CHARS: usize = 64;
const DEFAULT_LIMIT: u32 = 20;
const MAX_LIMIT: u32 = 50;
const MAX_OFFSET: u32 = 10_000;

struct PoetryContext {
    library: Arc<PoetryLibrary>,
    executor: Executor,
}

impl PoetryContext {
    fn search(&self, input: SearchInput) -> AppResult<SearchOutput> {
        if input.query.chars().count() > MAX_QUERY_CHARS {
            return Err(AppError::custom(CustomErrorCode::PoetryQueryInvalid));
        }
        let limit = input.limit.unwrap_or(DEFAULT_LIMIT);
        let offset = input.offset.unwrap_or(0);
        if !(1..=MAX_LIMIT).contains(&limit) || offset > MAX_OFFSET {
            return Err(AppError::custom(CustomErrorCode::PoetryQueryInvalid));
        }
        if let Some(ids) = &input.collection_ids {
            if ids.len() > MAX_COLLECTION_IDS
                || ids
                    .iter()
                    .any(|id| id.is_empty() || id.chars().count() > MAX_COLLECTION_ID_CHARS)
            {
                return Err(AppError::custom(CustomErrorCode::PoetryQueryInvalid));
            }
        }
        let db = self.library.db();
        if !db.exists() {
            return Ok(SearchOutput {
                items: Vec::new(),
                has_more: false,
                body_indexed: false,
            });
        }
        let result = db.search(&PoetrySearchRequest {
            query: input.query,
            scope: match input.scope {
                SearchScope::All => PoetrySearchScope::All,
                SearchScope::Title => PoetrySearchScope::Title,
                SearchScope::Author => PoetrySearchScope::Author,
                SearchScope::Body => PoetrySearchScope::Body,
            },
            collection_ids: input.collection_ids,
            limit,
            offset,
        })?;
        Ok(search_output(result))
    }

    fn detail(&self, input: DetailInput) -> AppResult<DetailOutput> {
        if input.uid.is_empty() || input.uid.chars().count() > MAX_UID_CHARS {
            return Err(AppError::custom(CustomErrorCode::PoetryQueryInvalid));
        }
        let db = self.library.db();
        if !db.exists() {
            return Err(
                AppError::custom(CustomErrorCode::PoetryPoemNotFound).with_arg("uid", &input.uid)
            );
        }
        let poem = db.poem_detail(&input.uid)?;
        Ok(DetailOutput {
            uid: poem.uid,
            collection_id: poem.collection_id,
            collection_name: poem.collection_name,
            title: poem.title,
            author: poem.author,
            dynasty: poem.dynasty,
            rhythmic: poem.rhythmic,
            chapter: poem.chapter,
            body: poem.body,
            notes: poem.notes,
            strains: poem.strains,
            author_bio: poem.author_bio.map(|bio| AuthorBioOutput {
                name: bio.name,
                dynasty: bio.dynasty,
                desc: bio.desc,
            }),
        })
    }
}

fn search_output(result: PoetrySearchResult) -> SearchOutput {
    SearchOutput {
        items: result.items.into_iter().map(summary_output).collect(),
        has_more: result.has_more,
        body_indexed: result.body_indexed,
    }
}

fn summary_output(item: PoemSummary) -> PoemSummaryOutput {
    PoemSummaryOutput {
        uid: item.uid,
        collection_id: item.collection_id,
        collection_name: item.collection_name,
        title: item.title,
        author: item.author,
        dynasty: item.dynasty,
        excerpt: item.excerpt,
    }
}

fn register<I, O>(
    context: &Arc<PoetryContext>,
    name: &'static str,
    description: &'static str,
    operation: impl Fn(&PoetryContext, Caller, I) -> AppResult<O> + Send + Sync + 'static,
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
    library: Arc<PoetryLibrary>,
    executor: Executor,
) -> AppResult<ModuleRegistration> {
    let context = Arc::new(PoetryContext { library, executor });
    let tools = vec![
        register(
            &context,
            "poetry_search",
            "Search original texts in the installed local poetry library. Read-only; does not sync, build indexes or call external services. Results are bounded to 50 items per page.",
            |context, _, input: SearchInput| context.search(input),
        )?,
        register(
            &context,
            "poetry_get",
            "Read one poem's original text and bibliographic data from the installed local poetry library. Read-only; omits external annotation packs.",
            |context, _, input: DetailInput| context.detail(input),
        )?,
    ];
    Ok(ModuleRegistration {
        id: "poetry",
        title: "古诗词",
        tools,
        lifecycle: None,
    })
}

#[cfg(test)]
mod tests;
