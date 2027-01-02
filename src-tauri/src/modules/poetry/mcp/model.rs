use rmcp::schemars::{self, JsonSchema};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Default, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub(crate) enum SearchScope {
    #[default]
    All,
    Title,
    Author,
    Body,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct SearchInput {
    pub query: String,
    #[serde(default)]
    pub scope: SearchScope,
    pub collection_ids: Option<Vec<String>>,
    pub limit: Option<u32>,
    pub offset: Option<u32>,
}

#[derive(Serialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PoemSummaryOutput {
    pub uid: String,
    pub collection_id: String,
    pub collection_name: String,
    pub title: String,
    pub author: String,
    pub dynasty: String,
    pub excerpt: String,
}

#[derive(Serialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SearchOutput {
    pub items: Vec<PoemSummaryOutput>,
    pub has_more: bool,
    pub body_indexed: bool,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct DetailInput {
    pub uid: String,
}

#[derive(Serialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AuthorBioOutput {
    pub name: String,
    pub dynasty: String,
    pub desc: String,
}

#[derive(Serialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub(crate) struct DetailOutput {
    pub uid: String,
    pub collection_id: String,
    pub collection_name: String,
    pub title: String,
    pub author: String,
    pub dynasty: String,
    pub rhythmic: String,
    pub chapter: String,
    pub body: Vec<String>,
    pub notes: Vec<String>,
    pub strains: Vec<String>,
    pub author_bio: Option<AuthorBioOutput>,
}
