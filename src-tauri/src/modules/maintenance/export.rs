use crate::app::services::AppServices;
use crate::core::activity::OperationContext;
use crate::error::AppResult;
use crate::models::{ExportSection, ImportMode, ImportPreview, ImportReport};
use tauri::State;

/// Serialize the selected sections as a JSON document, optionally encrypted
/// with a password (Argon2id + ChaCha20-Poly1305). The frontend handles the
/// save dialog / file write so browser dev mode works too.
#[tauri::command]
#[specta::specta]
pub async fn data_export(
    state: State<'_, AppServices>,
    sections: Vec<ExportSection>,
    password: Option<String>,
    request_id: Option<String>,
) -> AppResult<String> {
    let storage = state.storage.clone();
    let emit = state.backup_progress.clone();
    let event = request_id
        .as_deref()
        .filter(|id| uuid::Uuid::parse_str(id).is_ok())
        .map(|id| format!("app-data://backup-progress/{id}"));
    // Keep admission through serialization, Argon2 and the final log even if
    // the IPC waiter disappears. Document contents/passwords are not metadata.
    state
        .executor
        .blocking(OperationContext::new("data", "export", ""), move || {
            storage.export_document_with_progress(&sections, password.as_deref(), |progress| {
                if let Some(name) = &event {
                    emit(name, progress);
                }
            })
        })
        .await
}

/// Detect whether a file is an mftp export and whether it is encrypted.
#[tauri::command]
#[specta::specta]
pub async fn data_inspect(state: State<'_, AppServices>, raw: String) -> AppResult<ImportPreview> {
    let storage = state.storage.clone();
    state
        .executor
        .blocking_unlogged(move || storage.inspect_document(&raw))
        .await
}

#[tauri::command]
#[specta::specta]
pub async fn data_import(
    state: State<'_, AppServices>,
    raw: String,
    password: Option<String>,
    mode: ImportMode,
    request_id: Option<String>,
) -> AppResult<ImportReport> {
    let storage = state.storage.clone();
    let emit = state.backup_progress.clone();
    let event = request_id
        .as_deref()
        .filter(|id| uuid::Uuid::parse_str(id).is_ok())
        .map(|id| format!("app-data://backup-progress/{id}"));
    #[cfg(desktop)]
    let lifecycle = state.lifecycle.clone();
    #[cfg(desktop)]
    let mcp = state.mcp.clone();
    state
        .executor
        .blocking(OperationContext::new("data", "import", ""), move || {
            #[cfg(desktop)]
            lifecycle.ensure_no_busy(&[super::participants::MCP])?;
            let run = || {
                storage.import_document_with_progress(
                    &raw,
                    password.as_deref(),
                    mode,
                    |progress| {
                        if let Some(name) = &event {
                            emit(name, progress);
                        }
                    },
                )
            };
            #[cfg(desktop)]
            {
                mcp.server()?.while_stopped(run)
            }
            #[cfg(mobile)]
            {
                run()
            }
        })
        .await
}
