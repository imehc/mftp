use tauri::State;

use super::model::{
    McpCredentialInput, McpIssuedCredential, McpModuleInfo, McpServiceStatus, McpSnapshot,
};
use crate::core::activity::OperationContext;
use crate::core::execution::run_blocking;
use crate::{app::services::AppServices, error::AppResult};

#[tauri::command]
#[specta::specta]
pub async fn mcp_module_catalog(state: State<'_, AppServices>) -> AppResult<Vec<McpModuleInfo>> {
    Ok(state.mcp.registry.catalog())
}

#[tauri::command]
#[specta::specta]
pub async fn mcp_status(state: State<'_, AppServices>) -> AppResult<McpServiceStatus> {
    Ok(state.mcp.server()?.status())
}

#[tauri::command]
#[specta::specta]
pub async fn mcp_snapshot(state: State<'_, AppServices>) -> AppResult<McpSnapshot> {
    let server = state.mcp.server()?.clone();
    state
        .executor
        .blocking_unlogged(move || server.snapshot())
        .await
}

#[tauri::command]
#[specta::specta]
pub async fn mcp_configure(state: State<'_, AppServices>, port: u16) -> AppResult<()> {
    let server = state.mcp.server()?.clone();
    state
        .executor
        .blocking(
            OperationContext::new("mcp", "configure", port.to_string()),
            move || server.configure(port),
        )
        .await
}

#[tauri::command]
#[specta::specta]
pub async fn mcp_start(state: State<'_, AppServices>) -> AppResult<()> {
    state.lifecycle.check_admission()?;
    let result = state.mcp.server()?.start().await;
    state
        .executor
        .record_outcome(
            OperationContext::new("mcp", "start", "127.0.0.1"),
            result.as_ref().err().cloned(),
        )
        .await;
    result
}

#[tauri::command]
#[specta::specta]
pub async fn mcp_stop(state: State<'_, AppServices>) -> AppResult<()> {
    let server = state.mcp.server()?.clone();
    let result = run_blocking(move || {
        server.stop_blocking();
        Ok(())
    })
    .await;
    state
        .executor
        .record_outcome(
            OperationContext::new("mcp", "stop", "127.0.0.1"),
            result.as_ref().err().cloned(),
        )
        .await;
    result
}

#[tauri::command]
#[specta::specta]
pub async fn mcp_module_set_enabled(
    state: State<'_, AppServices>,
    module_id: String,
    enabled: bool,
) -> AppResult<()> {
    let server = state.mcp.server()?.clone();
    state
        .executor
        .blocking(
            OperationContext::new("mcp", "module_scope", module_id.clone()),
            move || server.set_module_enabled(&module_id, enabled),
        )
        .await
}

#[tauri::command]
#[specta::specta]
pub async fn mcp_credential_create(
    state: State<'_, AppServices>,
    input: McpCredentialInput,
) -> AppResult<McpIssuedCredential> {
    let server = state.mcp.server()?.clone();
    let name = input.name.trim().to_owned();
    state
        .executor
        .blocking(
            OperationContext::new("mcp", "credential_create", name),
            move || server.issue(input),
        )
        .await
}

#[tauri::command]
#[specta::specta]
pub async fn mcp_credential_update(
    state: State<'_, AppServices>,
    id: String,
    input: McpCredentialInput,
) -> AppResult<()> {
    let server = state.mcp.server()?.clone();
    state
        .executor
        .blocking(
            OperationContext::new("mcp", "credential_update", id.clone()),
            move || server.update(&id, input),
        )
        .await
}

#[tauri::command]
#[specta::specta]
pub async fn mcp_credential_rotate(
    state: State<'_, AppServices>,
    id: String,
    input: McpCredentialInput,
) -> AppResult<McpIssuedCredential> {
    let server = state.mcp.server()?.clone();
    state
        .executor
        .blocking(
            OperationContext::new("mcp", "credential_rotate", id.clone()),
            move || server.rotate(&id, input),
        )
        .await
}

#[tauri::command]
#[specta::specta]
pub async fn mcp_credential_revoke(state: State<'_, AppServices>, id: String) -> AppResult<()> {
    let server = state.mcp.server()?.clone();
    state
        .executor
        .blocking(
            OperationContext::new("mcp", "credential_revoke", id.clone()),
            move || server.revoke(&id),
        )
        .await
}
