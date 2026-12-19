use serde::{Deserialize, Serialize};
use specta::Type;

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TransferProgress {
    pub id: String,
    pub phase: String,
    pub transferred: u64,
    pub total: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub scanned_files: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TransferControlSnapshot {
    pub id: String,
    pub revision: u64,
    pub paused: bool,
    pub pausable: bool,
    pub cancelling: bool,
    pub error: Option<crate::error::AppError>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ActivityLog {
    pub id: String,
    pub created_at: i64,
    pub source: String,
    pub ip: String,
    pub request_type: String,
    pub result: String,
    #[serde(default)]
    pub detail: Option<String>,
    #[serde(default)]
    pub operation_id: Option<String>,
    /// Full structured error for failed/canceled rows: versioned payload on
    /// new writes, compatibility-wrapped text on pre-column rows. Localized
    /// by the frontend through kind/code; `detail` keeps business metadata.
    #[serde(default)]
    pub error: Option<crate::error::AppError>,
}

/// A data section that can be exported; add a variant per exportable module.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum ExportSection {
    Music,
    Vault,
    Hosts,
    Todo,
    Lan,
    AiTranslations,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum BackupOperation {
    Export,
    Import,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum BackupStage {
    ReadingSection,
    Encrypting,
    Serializing,
    Parsing,
    Decrypting,
    ImportingSection,
    Committing,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BackupProgress {
    pub operation: BackupOperation,
    pub stage: BackupStage,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub section: Option<ExportSection>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub completed_sections: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub total_sections: Option<u32>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum AppDataModule {
    Music,
    MusicCache,
    Vault,
    Hosts,
    Todo,
    Poetry,
    ActivityLogs,
    TranslationModels,
    Cache,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum AppDataUsageStage {
    Database,
    TranslationModels,
    Music,
    Keys,
    Cache,
    Logs,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct AppDataUsageProgress {
    pub stage: AppDataUsageStage,
    pub scanned_files: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct AppDataUsage {
    pub music_bytes: u64,
    /// Downloaded music audio files stored inside the app data directory.
    pub music_downloads_bytes: u64,
    /// Recently played music cache files (up to 50 tracks).
    pub music_cache_bytes: u64,
    pub vault_bytes: u64,
    pub hosts_bytes: u64,
    pub todo_bytes: u64,
    pub main_database_bytes: u64,
    pub poetry_database_bytes: u64,
    pub activity_logs_bytes: u64,
    /// Downloaded translation models, including partial downloads.
    pub translation_model_bytes: u64,
    /// Private keys persisted as files outside the main database.
    pub keys_bytes: u64,
    /// Everything else under the data directory: temp files and caches.
    pub cache_bytes: u64,
    /// Encrypted local index cache for macOS agent sessions.
    pub agent_session_cache_bytes: u64,
    pub total_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct AppDataClearResult {
    pub module: AppDataModule,
    pub records_deleted: u32,
    pub bytes_freed: Option<u64>,
    pub usage_error: Option<crate::error::AppError>,
    pub preserved: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct AppDataResetResult {
    pub progress: AppDataResetProgress,
    pub failures: Vec<AppDataResetFailure>,
    pub records_deleted: u32,
    pub bytes_freed: Option<u64>,
    pub usage_error: Option<crate::error::AppError>,
    pub preserved: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum AppDataResetStep {
    Poetry,
    Credentials,
    Translation,
    Music,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct AppDataResetProgress {
    pub id: String,
    pub records_deleted: u32,
    pub pending: Vec<AppDataResetStep>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct AppDataResetFailure {
    pub step: AppDataResetStep,
    pub error: crate::error::AppError,
}

/// How imported records are applied to existing data.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum ImportMode {
    /// Clear the section first, then insert everything from the file.
    Overwrite,
    /// Update records with matching ids, insert the rest.
    Merge,
    /// Insert everything as new records with fresh ids.
    Append,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ImportPreview {
    pub encrypted: bool,
    /// Empty for encrypted files until they are decrypted during import.
    pub sections: Vec<ExportSection>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ImportSectionReport {
    pub section: ExportSection,
    pub inserted: u32,
    pub updated: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ImportReport {
    pub sections: Vec<ImportSectionReport>,
}
