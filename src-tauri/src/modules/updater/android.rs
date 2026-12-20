//! In-app update implementation that only compiles for the Android target.
//!
//! The commands themselves stay available on every platform so the IPC contract
//! and generated bindings are identical; non-Android targets answer with
//! `updater:unsupported` and never reach this module.

use super::commands::AndroidUpdateDownloadInput;
use super::manifest;
use super::model::{
    AndroidUpdateDownload, AndroidUpdateInfo, AndroidUpdateInstall, AndroidUpdateProgress,
};
use crate::app::services::AppServices;
use crate::core::activity::OperationContext;
use crate::core::diagnostics::{DiagnosticBodyEnd, DiagnosticRecorder, Diagnostics};
use crate::error::{AppError, AppResult};
use reqwest::blocking::Client;
use reqwest::header::{HeaderMap, LOCATION};
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::PathBuf;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex, OnceLock,
};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

const PROGRESS_EVENT: &str = "android-updater://progress";
const MAX_APK_BYTES: u64 = 512 * 1024 * 1024;

static DOWNLOAD_CANCEL: OnceLock<Mutex<Option<Arc<AtomicBool>>>> = OnceLock::new();

fn cancel_slot() -> &'static Mutex<Option<Arc<AtomicBool>>> {
    DOWNLOAD_CANCEL.get_or_init(|| Mutex::new(None))
}

fn client() -> AppResult<Client> {
    Client::builder()
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(30 * 60))
        .redirect(reqwest::redirect::Policy::none())
        .user_agent("mftp-android-updater")
        .build()
        .map_err(|error| {
            AppError::external("updater:check_failed", error.without_url().to_string())
        })
}

fn response_headers(values: &HeaderMap) -> Vec<(String, Vec<u8>)> {
    crate::core::diagnostics::headers_to_pairs(values)
}

fn cache_dir<R: tauri::Runtime>(app: &AppHandle<R>) -> AppResult<PathBuf> {
    let path = app
        .path()
        .app_cache_dir()
        .map_err(AppError::from)?
        .join("android-updates");
    fs::create_dir_all(&path).map_err(AppError::from)?;
    Ok(path)
}

fn digest_hex(bytes: &[u8]) -> String {
    crate::core::hex::encode_hex(bytes)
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
            let remote = manifest::fetch(&diagnostics, correlation.as_deref())?;
            Ok(manifest::update_info(
                remote,
                native.version_name,
                native.version_code,
            ))
        })
        .await
}

pub(super) async fn download(
    app: AppHandle,
    state: &AppServices,
    input: AndroidUpdateDownloadInput,
) -> AppResult<AndroidUpdateDownload> {
    if !input.url.starts_with("https://")
        || input.size == 0
        || input.size > MAX_APK_BYTES
        || input.version_code == 0
        || input.sha256.len() != 64
        || !input.sha256.chars().all(|ch| ch.is_ascii_hexdigit())
    {
        return Err(AppError::external(
            "updater:download_failed",
            "Android update download parameters are invalid",
        ));
    }
    let cancel = Arc::new(AtomicBool::new(false));
    {
        let mut slot = cancel_slot().lock().map_err(|_| {
            AppError::external("updater:download_failed", "Updater state is unavailable")
        })?;
        if slot.is_some() {
            return Err(AppError::external(
                "updater:download_failed",
                "An update download is already running",
            ));
        }
        *slot = Some(cancel.clone());
    }
    // The slot is cleared even when the worker fails, so a retry is never
    // blocked by a stale cancel token.
    let diagnostics = state.diagnostics.clone();
    let log = diagnostics.begin("updater", "android_download", &input.url);
    let mut context = OperationContext::new(
        "updater",
        "android_download",
        input.version_code.to_string(),
    );
    context.operation_id = log.as_ref().map(|entry| entry.id().to_owned());
    let correlation = context.operation_id.clone();
    let result = state
        .executor
        .blocking_diagnostic(context, log, move || {
            download_apk(&app, &diagnostics, correlation.as_deref(), input, cancel)
        })
        .await;
    if let Ok(mut slot) = cancel_slot().lock() {
        *slot = None;
    }
    result
}

fn open_apk_response(
    client: &Client,
    address: &str,
    diagnostics: &Diagnostics,
    correlation: Option<&str>,
) -> AppResult<(reqwest::blocking::Response, Option<DiagnosticRecorder>)> {
    let mut url = reqwest::Url::parse(address).map_err(|error| {
        AppError::external(
            "updater:download_failed",
            format!("Invalid APK URL: {error}"),
        )
    })?;
    for hop in 0..6 {
        let mut child = if hop > 0 {
            let mut recorder = diagnostics.begin("updater", "android_download", url.as_str());
            if let (Some(recorder), Some(id)) = (recorder.as_mut(), correlation) {
                recorder.correlation(id);
            }
            recorder
        } else {
            None
        };
        let req_headers = vec![("User-Agent".into(), b"mftp-android-updater".to_vec())];
        if let Some(recorder) = child.as_mut() {
            recorder.http_request("GET", url.as_str(), req_headers, &[]);
        } else {
            crate::core::diagnostics::context::record(|recorder| {
                recorder.http_request("GET", url.as_str(), req_headers, &[]);
            });
        }
        let response = match client.get(url.clone()).send() {
            Ok(response) => response,
            Err(error) => {
                if let Some(recorder) = child.as_mut() {
                    recorder.transport_error(&error);
                } else {
                    crate::core::diagnostics::context::record(|recorder| {
                        recorder.transport_error(&error);
                    });
                }
                let app_error =
                    AppError::external("updater:download_failed", error.without_url().to_string());
                if let Some(recorder) = child.as_mut() {
                    recorder.finish(Some(&app_error));
                }
                return Err(app_error);
            }
        };
        let status = response.status();
        let headers = response_headers(response.headers());
        if let Some(recorder) = child.as_mut() {
            recorder.http_response(status.as_u16(), headers);
        } else {
            crate::core::diagnostics::context::record(|recorder| {
                recorder.http_response(status.as_u16(), headers);
            });
        }
        if status.is_redirection() {
            let note = serde_json::json!({
                "stage": "redirect",
                "hop": hop + 1,
                "bodyCaptured": false,
                "reason": "redirect body not read",
            });
            if let Some(recorder) = child.as_mut() {
                recorder.protocol_event(&note);
                recorder.response_end(DiagnosticBodyEnd::Complete);
            } else {
                crate::core::diagnostics::context::record(|recorder| {
                    recorder.protocol_event(&note);
                    recorder.response_end(DiagnosticBodyEnd::Complete);
                });
            }
            let next_result = (|| -> AppResult<reqwest::Url> {
                let location = response
                    .headers()
                    .get(LOCATION)
                    .and_then(|value| value.to_str().ok())
                    .ok_or_else(|| {
                        AppError::external(
                            "updater:download_failed",
                            "APK redirect has no valid Location",
                        )
                    })?;
                let next = url.join(location).map_err(|error| {
                    AppError::external(
                        "updater:download_failed",
                        format!("Invalid APK redirect: {error}"),
                    )
                })?;
                if next.scheme() != "https"
                    || !next.username().is_empty()
                    || next.password().is_some()
                    || hop == 5
                {
                    return Err(AppError::external(
                        "updater:download_failed",
                        "APK redirect is not allowed",
                    ));
                }
                Ok(next)
            })();
            if let Some(recorder) = child.as_mut() {
                recorder.finish(next_result.as_ref().err());
            }
            url = next_result?;
            continue;
        }
        return Ok((response, child));
    }
    Err(AppError::external(
        "updater:download_failed",
        "APK redirect limit exceeded",
    ))
}

fn download_apk<R: tauri::Runtime>(
    app: &AppHandle<R>,
    diagnostics: &Diagnostics,
    correlation: Option<&str>,
    input: AndroidUpdateDownloadInput,
    cancel: Arc<AtomicBool>,
) -> AppResult<AndroidUpdateDownload> {
    let dir = cache_dir(app)?;
    let path = dir.join(format!(
        "update-{}-{}.apk",
        input.version_code,
        input.sha256.to_ascii_lowercase()
    ));
    let cleanup = || {
        let _ = fs::remove_file(&path);
    };
    if let Ok(entries) = fs::read_dir(&dir) {
        for entry in entries.flatten() {
            let candidate = entry.path();
            if candidate != path
                && candidate.extension().and_then(|value| value.to_str()) == Some("apk")
            {
                let _ = fs::remove_file(candidate);
            }
        }
    }
    if path.is_file() {
        let metadata = fs::metadata(&path).map_err(AppError::from)?;
        if metadata.len() == input.size {
            let mut cached = File::open(&path).map_err(AppError::from)?;
            let mut hasher = Sha256::new();
            let mut buffer = [0u8; 64 * 1024];
            loop {
                let read = cached.read(&mut buffer).map_err(AppError::from)?;
                if read == 0 {
                    break;
                }
                hasher.update(&buffer[..read]);
            }
            if digest_hex(hasher.finalize().as_ref()).eq_ignore_ascii_case(&input.sha256) {
                crate::core::diagnostics::context::event(&serde_json::json!({
                    "stage": "cache_hit",
                    "size": input.size,
                    "versionCode": input.version_code,
                }));
                let _ = app.emit(
                    PROGRESS_EVENT,
                    AndroidUpdateProgress {
                        phase: "verifying".into(),
                        downloaded: input.size,
                        total: input.size,
                    },
                );
                return Ok(AndroidUpdateDownload {
                    path: path.to_string_lossy().into_owned(),
                    downloaded: input.size,
                    total: input.size,
                    version_code: input.version_code,
                });
            }
        }
        cleanup();
    }
    let http = client()?;
    let (mut response, mut child_log) =
        open_apk_response(&http, &input.url, diagnostics, correlation)?;
    let result = (|| {
        if !response.status().is_success() {
            if let Some(recorder) = child_log.as_mut() {
                recorder.response_end(DiagnosticBodyEnd::Complete);
            } else {
                crate::core::diagnostics::context::record(|recorder| {
                    recorder.response_end(DiagnosticBodyEnd::Complete);
                });
            }
            return Err(AppError::external(
                "updater:download_failed",
                format!("APK download returned HTTP {}", response.status()),
            ));
        }
        if response
            .content_length()
            .is_some_and(|length| length > MAX_APK_BYTES)
        {
            return Err(AppError::external(
                "updater:download_failed",
                "APK is too large",
            ));
        }
        let mut file = File::create(&path).map_err(AppError::from)?;
        let mut hasher = Sha256::new();
        let mut downloaded = 0u64;
        let mut buffer = [0u8; 64 * 1024];
        let _ = app.emit(
            PROGRESS_EVENT,
            AndroidUpdateProgress {
                phase: "connecting".into(),
                downloaded: 0,
                total: input.size,
            },
        );
        loop {
            if cancel.load(Ordering::Relaxed) {
                return Err(AppError::external(
                    "updater:download_cancelled",
                    "Android update download was cancelled",
                ));
            }
            let read = response.read(&mut buffer).map_err(|error| {
                if let Some(recorder) = child_log.as_mut() {
                    recorder.transport_error(&error);
                    recorder.response_end(DiagnosticBodyEnd::Interrupted);
                } else {
                    crate::core::diagnostics::context::record(|recorder| {
                        recorder.transport_error(&error);
                        recorder.response_end(DiagnosticBodyEnd::Interrupted);
                    });
                }
                AppError::external("updater:download_failed", error.to_string())
            })?;
            if read == 0 {
                break;
            }
            downloaded = downloaded.saturating_add(read as u64);
            if downloaded > input.size || downloaded > MAX_APK_BYTES {
                return Err(AppError::external(
                    "updater:download_failed",
                    "APK size exceeds manifest",
                ));
            }
            file.write_all(&buffer[..read]).map_err(AppError::from)?;
            hasher.update(&buffer[..read]);
            if let Some(recorder) = child_log.as_mut() {
                recorder.response_omitted_bytes(read);
                recorder.progress("download", downloaded, Some(input.size));
            } else {
                crate::core::diagnostics::context::record(|recorder| {
                    recorder.response_omitted_bytes(read);
                    recorder.progress("download", downloaded, Some(input.size));
                });
            }
            let _ = app.emit(
                PROGRESS_EVENT,
                AndroidUpdateProgress {
                    phase: "downloading".into(),
                    downloaded,
                    total: input.size,
                },
            );
        }
        file.flush().map_err(AppError::from)?;
        if downloaded != input.size {
            return Err(AppError::external(
                "updater:download_failed",
                "APK size does not match manifest",
            ));
        }
        let digest = digest_hex(hasher.finalize().as_ref());
        if !digest.eq_ignore_ascii_case(&input.sha256) {
            return Err(AppError::external(
                "updater:download_failed",
                "APK SHA-256 does not match manifest",
            ));
        }
        let summary = serde_json::json!({
            "bodyCaptured": false,
            "reason": "binary APK payload not captured",
            "downloaded": downloaded,
            "expectedSize": input.size,
            "sha256Verified": true,
        });
        if let Some(recorder) = child_log.as_mut() {
            recorder.response_end(DiagnosticBodyEnd::Complete);
            recorder.protocol_event(&summary);
        } else {
            crate::core::diagnostics::context::record(|recorder| {
                recorder.response_end(DiagnosticBodyEnd::Complete);
                recorder.protocol_event(&summary);
            });
        }
        let _ = app.emit(
            PROGRESS_EVENT,
            AndroidUpdateProgress {
                phase: "verifying".into(),
                downloaded,
                total: input.size,
            },
        );
        Ok(AndroidUpdateDownload {
            path: path.to_string_lossy().into_owned(),
            downloaded,
            total: input.size,
            version_code: input.version_code,
        })
    })();
    if let Some(recorder) = child_log.as_mut() {
        recorder.finish(result.as_ref().err());
    }
    if result.is_err() {
        cleanup();
    }
    result
}

pub(super) fn cancel() -> AppResult<()> {
    let slot = cancel_slot().lock().map_err(|_| {
        AppError::external("updater:download_failed", "Updater state is unavailable")
    })?;
    if let Some(cancel) = slot.as_ref() {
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
