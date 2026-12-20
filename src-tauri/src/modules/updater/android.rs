//! In-app update implementation that only compiles for the Android target.
//!
//! The commands themselves stay available on every platform so the IPC contract
//! and generated bindings are identical; non-Android targets answer with
//! `updater:unsupported` and never reach this module.

use super::commands::AndroidUpdateDownloadInput;
use super::model::{AndroidUpdateDownload, AndroidUpdateInfo, AndroidUpdateInstall};
use super::{download as apk, manifest};
use crate::app::services::AppServices;
use crate::core::activity::OperationContext;
use crate::error::{AppError, AppResult};
use std::fs;
use std::path::PathBuf;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex, Weak,
};

use tauri::{AppHandle, Emitter, Manager};

const PROGRESS_EVENT: &str = "android-updater://progress";

// The blocking worker owns the strong reference, including when the command is dropped.
static DOWNLOAD_CANCEL: Mutex<Weak<AtomicBool>> = Mutex::new(Weak::new());

fn cache_dir<R: tauri::Runtime>(app: &AppHandle<R>) -> AppResult<PathBuf> {
    let path = app
        .path()
        .app_cache_dir()
        .map_err(AppError::from)?
        .join("android-updates");
    fs::create_dir_all(&path).map_err(AppError::from)?;
    Ok(path)
}

pub(super) async fn check(app: &AppHandle, state: &AppServices) -> AppResult<AndroidUpdateInfo> {
    let app = app.clone();
    let diagnostics = state.diagnostics.clone();
    let log = diagnostics.begin("updater", "android_check", manifest::URL);
    let mut context = OperationContext::new("updater", "android_check", "release");
    context.operation_id = log.as_ref().map(|log| log.id().to_owned());
    let correlation = context.operation_id.clone();
    state
        .executor
        .blocking_diagnostic(context, log, move || {
            let native = tauri_plugin_android_updater::app_info(&app).map_err(|error| {
                crate::core::diagnostics::context::record(|log| log.transport_error(&error));
                AppError::external("updater:check_failed", error).with_arg("stage", "app_info")
            })?;
            crate::core::diagnostics::context::event(&serde_json::json!({
                "stage": "app_info",
                "currentVersion": native.version_name,
                "currentVersionCode": native.version_code,
            }));
            let dir = cache_dir(&app)?;
            apk::prune_installed(&dir, native.version_code)?;
            let remote = manifest::fetch(&diagnostics, correlation.as_deref())?;
            let mut info = manifest::update_info(remote, native.version_name, native.version_code);
            if info.available {
                info.resume_bytes =
                    apk::resume_bytes(&dir, info.version_code, &info.sha256, info.size)?;
            }
            Ok(info)
        })
        .await
}

pub(super) async fn download(
    app: AppHandle,
    state: &AppServices,
    input: AndroidUpdateDownloadInput,
) -> AppResult<AndroidUpdateDownload> {
    apk::validate(&input)?;
    let cancel = Arc::new(AtomicBool::new(false));
    {
        let mut slot = DOWNLOAD_CANCEL.lock().map_err(|_| {
            AppError::external("updater:download_failed", "Updater state is unavailable")
        })?;
        if slot.upgrade().is_some() {
            return Err(AppError::external(
                "updater:download_failed",
                "An update download is already running",
            ));
        }
        *slot = Arc::downgrade(&cancel);
    }
    let diagnostics = state.diagnostics.clone();
    let log = diagnostics.begin("updater", "android_download", &input.url);
    let mut context = OperationContext::new(
        "updater",
        "android_download",
        input.version_code.to_string(),
    );
    context.operation_id = log.as_ref().map(|entry| entry.id().to_owned());
    let correlation = context.operation_id.clone();
    state
        .executor
        .blocking_diagnostic(context, log, move || {
            apk::fetch(
                &cache_dir(&app)?,
                &diagnostics,
                correlation.as_deref(),
                &input,
                &cancel,
                |progress| {
                    let _ = app.emit(PROGRESS_EVENT, progress);
                },
            )
        })
        .await
}

pub(super) fn cancel() -> AppResult<()> {
    let slot = DOWNLOAD_CANCEL.lock().map_err(|_| {
        AppError::external("updater:download_failed", "Updater state is unavailable")
    })?;
    if let Some(cancel) = slot.upgrade() {
        cancel.store(true, Ordering::Relaxed);
    }
    Ok(())
}

pub(super) fn discard(app: &AppHandle, path: String) -> AppResult<()> {
    let file = std::path::PathBuf::from(path)
        .canonicalize()
        .map_err(AppError::from)?;
    let root = cache_dir(app)?.canonicalize().map_err(AppError::from)?;
    if file.parent() != Some(root.as_path())
        || file.extension().and_then(|value| value.to_str()) != Some("apk")
    {
        return Err(AppError::external(
            "updater:download_failed",
            "Invalid Android update cache path",
        ));
    }
    fs::remove_file(file).map_err(AppError::from)
}

pub(super) async fn install(
    app: AppHandle,
    state: &AppServices,
    path: String,
    expected_version_code: u64,
) -> AppResult<AndroidUpdateInstall> {
    let version = expected_version_code.to_string();
    let log = state
        .diagnostics
        .begin("updater", "android_install", &version);
    let context = OperationContext::new("updater", "android_install", version);
    state
        .executor
        .blocking_diagnostic(context, log, move || {
            let reply = tauri_plugin_android_updater::install(&app, path, expected_version_code)
                .map_err(|error| AppError::external("updater:install_failed", error))?;
            crate::core::diagnostics::context::event(&serde_json::json!({
                "expectedVersionCode": expected_version_code,
                "outcome": reply.outcome,
            }));
            match reply.outcome.as_str() {
                "installed" | "permission_required" | "cancelled" => Ok(AndroidUpdateInstall {
                    outcome: reply.outcome,
                }),
                "invalid" => Err(AppError::external(
                    "updater:invalid_apk",
                    "Android update package is invalid or no longer available",
                )),
                _ => Err(AppError::external(
                    "updater:install_failed",
                    "Android installer did not confirm the update",
                )
                .with_arg("outcome", reply.outcome)),
            }
        })
        .await
}

pub(super) async fn open_install_settings(app: AppHandle, state: &AppServices) -> AppResult<()> {
    let log = state
        .diagnostics
        .begin("updater", "android_install_settings", "package");
    let context = OperationContext::new("updater", "android_install_settings", "package");
    state
        .executor
        .blocking_diagnostic(context, log, move || {
            tauri_plugin_android_updater::open_install_settings(&app)
                .map_err(|error| AppError::external("updater:install_permission", error))
        })
        .await
}
