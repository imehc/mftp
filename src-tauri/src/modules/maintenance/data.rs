use crate::app::services::AppServices;
use crate::error::AppResult;
use crate::models::{AppDataClearResult, AppDataModule, AppDataResetResult, AppDataUsage};
use std::sync::Arc;
use tauri::State;

use crate::core::execution::run_blocking;

use super::participants;

/// Module → participants with live domain work outside the drained Executor
/// lease. The busy capability itself is registered once with Lifecycle at
/// service construction (`app/services.rs`), so this table names ids only.
fn participants_for(module: AppDataModule) -> &'static [&'static str] {
    match module {
        AppDataModule::Hosts => &[participants::SSH],
        AppDataModule::Music => &[participants::MUSIC],
        AppDataModule::Poetry => &[participants::POETRY],
        // The LAN HTTP hot path writes through the shared file writer; drain it
        // before clearing so no request can append into the cleared generation.
        #[cfg(desktop)]
        AppDataModule::ActivityLogs => &[participants::LAN_TRANSFER],
        #[cfg(mobile)]
        AppDataModule::ActivityLogs => &[],
        AppDataModule::TranslationModels => &[participants::TRANSLATION],
        #[cfg(desktop)]
        AppDataModule::Todo => &[participants::MCP],
        #[cfg(mobile)]
        AppDataModule::Todo => &[],
        AppDataModule::Vault | AppDataModule::Cache | AppDataModule::MusicCache => &[],
    }
}

// The frontend localizes this stable key; the backend must not ship display copy.
pub(super) const PRESERVED_USER_FILES: &str = "downloads-and-lan-shared-files";

#[tauri::command]
#[specta::specta]
pub async fn app_data_usage(state: State<'_, AppServices>) -> AppResult<AppDataUsage> {
    let storage = state.storage.clone();
    state
        .executor
        .blocking_unlogged(move || storage.app_data_usage())
        .await
}

#[tauri::command]
#[specta::specta]
pub async fn app_data_clear(
    state: State<'_, AppServices>,
    module: AppDataModule,
) -> AppResult<AppDataClearResult> {
    let maintenance = state.executor.maintenance().await?;
    let ssh_maintenance = state.manager.maintenance().await?;
    state.lifecycle.ensure_no_busy(participants_for(module))?;
    let storage = state.storage.clone();
    let result = match module {
        AppDataModule::Vault
        | AppDataModule::Hosts
        | AppDataModule::Todo
        | AppDataModule::ActivityLogs
        | AppDataModule::Music => {
            run_blocking(move || {
                let _maintenance = maintenance;
                let _ssh_maintenance = ssh_maintenance;
                let before = storage.app_data_usage();
                let count = storage.clear_data_module(module)?;
                Ok(storage.data_clear_result(module, count, before, Vec::new()))
            })
            .await?
        }
        AppDataModule::TranslationModels => {
            let translation = state.translation.clone();
            run_blocking(move || {
                let _maintenance = maintenance;
                let _ssh_maintenance = ssh_maintenance;
                let before = storage.app_data_usage();
                translation.clear()?;
                Ok(storage.data_clear_result(
                    AppDataModule::TranslationModels,
                    0,
                    before,
                    Vec::new(),
                ))
            })
            .await?
        }
        AppDataModule::Cache => {
            run_blocking(move || {
                let _maintenance = maintenance;
                let _ssh_maintenance = ssh_maintenance;
                let before = storage.app_data_usage();
                let count = storage.clear_cache()?;
                Ok(storage.data_clear_result(AppDataModule::Cache, count, before, Vec::new()))
            })
            .await?
        }
        AppDataModule::MusicCache => {
            let music = state.music.clone();
            run_blocking(move || {
                let _maintenance = maintenance;
                let _ssh_maintenance = ssh_maintenance;
                let before = storage.app_data_usage();
                let count = music.clear_cache(&storage)?;
                Ok(storage.data_clear_result(
                    AppDataModule::MusicCache,
                    count,
                    before,
                    Vec::new(),
                ))
            })
            .await?
        }
        AppDataModule::Poetry => {
            let storage = state.storage.clone();
            let poetry = state.poetry.clone();
            run_blocking(move || {
                let _maintenance = maintenance;
                let _ssh_maintenance = ssh_maintenance;
                let before = storage.app_data_usage();
                poetry.delete_database()?;
                Ok(storage.data_clear_result(AppDataModule::Poetry, 0, before, Vec::new()))
            })
            .await?
        }
    };
    Ok(result)
}

#[tauri::command]
#[specta::specta]
pub async fn app_data_reset(state: State<'_, AppServices>) -> AppResult<AppDataResetResult> {
    let maintenance = Arc::new(state.executor.maintenance().await?);
    super::reset::run_owned(state.inner().clone(), maintenance, None).await
}

#[cfg(test)]
#[path = "data_tests.rs"]
mod tests;
