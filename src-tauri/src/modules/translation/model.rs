use serde::{Deserialize, Serialize};
use specta::Type;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum TranslationTier {
    Light,
    Balanced,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum TranslationRestriction {
    LicenseReview,
    PendingValidation,
    PhysicalMemory,
    MemoryPressure,
    Storage,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum TranslationRecommendation {
    LowMemory,
    Balanced,
}

#[derive(Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TranslationModel {
    pub id: String,
    pub name: String,
    pub family: String,
    pub quantization: String,
    pub bytes: f64,
    pub license: Option<String>,
    pub source_url: String,
    pub installed: bool,
    pub downloaded_bytes: f64,
    pub tier: TranslationTier,
    pub restriction: Option<TranslationRestriction>,
    pub recommendation: Option<TranslationRecommendation>,
}

#[derive(Clone, Copy, Serialize, Type, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum TranslationPhase {
    Preparing,
    Downloading,
    Verifying,
    Loading,
    Generating,
    Stopping,
}

#[derive(Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TranslationTask {
    pub request_id: String,
    pub model_id: String,
    pub phase: TranslationPhase,
    pub completed_bytes: f64,
    pub total_bytes: f64,
}

#[derive(Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TranslationSnapshot {
    pub models: Vec<TranslationModel>,
    pub selected_id: String,
    pub task: Option<TranslationTask>,
}

#[derive(Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TranslationOutput {
    pub request_id: String,
    pub sequence: u32,
    pub text: String,
}

#[derive(Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TranslationRequest {
    #[cfg_attr(
        not(any(target_os = "macos", windows)),
        expect(
            dead_code,
            reason = "Shared IPC field used by the native selection panel"
        )
    )]
    #[serde(default)]
    pub selection_id: Option<String>,
    pub request_id: String,
    pub model_id: String,
    pub text: String,
    pub source_language: String,
    pub target_language: String,
}

#[derive(Clone, Deserialize, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TranslationPreferences {
    pub chinese_target: String,
    pub english_target: String,
    pub save_history: bool,
}

#[derive(Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TranslationHistoryEntry {
    pub id: String,
    pub created_at: f64,
    pub source_language: String,
    pub target_language: String,
    pub original: String,
    pub translated: String,
    pub from_selection: bool,
    pub model_id: Option<String>,
}
