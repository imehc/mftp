use rmcp::schemars::{self, JsonSchema};
use serde::{Deserialize, Serialize};

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct TranslateInput {
    pub text: String,
    pub source_language: String,
    pub target_language: String,
    pub model_id: Option<String>,
}

#[derive(Serialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub(crate) struct TranslateOutput {
    pub text: String,
    pub source_language: String,
    pub target_language: String,
    pub model_id: String,
}
