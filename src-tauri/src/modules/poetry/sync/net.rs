//! Poetry sync orchestration: pull only the catalog files needed by each
//! collection through the GitHub tree listing plus per-file downloads, with a
//! desktop-only tarball fallback when the file channel fails.

use std::fs;
#[cfg(desktop)]
use std::io::{Read, Write};
use std::path::Path;
use std::sync::atomic::AtomicBool;
use std::sync::atomic::Ordering;
use std::sync::Arc;

#[cfg(desktop)]
use super::github::{
    download_progress, fetch_needed_blobs, request_headers, resolve_source_sha, response_headers,
    USER_AGENT,
};
#[cfg(not(desktop))]
use super::github::{download_progress, fetch_needed_blobs, resolve_source_sha};
#[cfg(not(desktop))]
use super::ingest::import_extracted_dir;
#[cfg(desktop)]
use super::ingest::{extract_selected, import_extracted_dir};
#[cfg(desktop)]
use crate::core::diagnostics::{DiagnosticBodyEnd, Diagnostics};
use crate::error::{AppError, AppResult, CustomErrorCode};
use crate::modules::poetry::catalog::Catalog;

use super::{PoetryLibrary, ProgressFn};

#[cfg(all(test, desktop))]
#[path = "net_tests.rs"]
mod probe;

#[cfg(desktop)]
pub(super) fn run_network_sync(
    library: &Arc<PoetryLibrary>,
    progress: &ProgressFn<'_>,
    ids: &[String],
    cancelled: &AtomicBool,
) -> AppResult<()> {
    let catalog = Catalog::load()?;

    // Announce the job before any network work: resolving upstream shas and
    // the connect/TLS handshake both take seconds on a slow route, and the UI
    // keys its toast and busy state off progress events. Without this the
    // page looks frozen until the first 256 KiB have been streamed.
    progress(download_progress(0, None));

    let tmp = library.tmp_dir();
    fs::create_dir_all(&tmp).map_err(AppError::from)?;
    let result = download_and_import(library, progress, &catalog, ids, &tmp, cancelled);
    let _ = fs::remove_dir_all(&tmp);
    result
}

#[cfg(not(desktop))]
pub(super) fn run_network_sync(
    library: &Arc<PoetryLibrary>,
    progress: &ProgressFn<'_>,
    ids: &[String],
    cancelled: &AtomicBool,
) -> AppResult<()> {
    let catalog = Catalog::load()?;
    progress(download_progress(0, None));
    let tmp = library.tmp_dir();
    fs::create_dir_all(&tmp).map_err(AppError::from)?;
    let result = download_and_import_blobs(library, progress, &catalog, ids, &tmp, cancelled);
    let _ = fs::remove_dir_all(&tmp);
    result
}

#[cfg(not(desktop))]
fn download_and_import_blobs(
    library: &Arc<PoetryLibrary>,
    progress: &ProgressFn<'_>,
    catalog: &Catalog,
    ids: &[String],
    tmp: &Path,
    cancelled: &AtomicBool,
) -> AppResult<()> {
    for source_id in catalog.sources_for(ids) {
        if cancelled.load(Ordering::SeqCst) {
            return Err(AppError::custom(CustomErrorCode::PoetrySyncCancelled));
        }
        let Some(spec) = catalog.sources.get(source_id) else {
            continue;
        };
        let extract_dir = tmp.join(format!("extract-{source_id}"));
        let _ = fs::remove_dir_all(&extract_dir);
        fs::create_dir_all(&extract_dir).map_err(AppError::from)?;
        fetch_needed_blobs(
            library.diagnostics(),
            progress,
            spec,
            catalog,
            ids,
            &extract_dir,
            cancelled,
        )?;
        let sha = resolve_source_sha(library.diagnostics(), catalog, source_id);
        import_extracted_dir(
            library,
            progress,
            &extract_dir,
            ids,
            &|_| sha.clone(),
            cancelled,
        )?;
        let _ = fs::remove_dir_all(&extract_dir);
    }
    Ok(())
}

#[cfg(desktop)]
fn download_and_import(
    library: &Arc<PoetryLibrary>,
    progress: &ProgressFn<'_>,
    catalog: &Catalog,
    ids: &[String],
    tmp: &Path,
    cancelled: &AtomicBool,
) -> AppResult<()> {
    for source_id in catalog.sources_for(ids) {
        if cancelled.load(Ordering::SeqCst) {
            return Err(AppError::custom(CustomErrorCode::PoetrySyncCancelled));
        }
        let Some(spec) = catalog.sources.get(source_id) else {
            continue;
        };
        let extract_dir = tmp.join(format!("extract-{source_id}"));
        let _ = fs::remove_dir_all(&extract_dir);
        fs::create_dir_all(&extract_dir).map_err(AppError::from)?;

        // Pull only the files the selected collections need. Any failure falls
        // back to the whole tarball, so behaviour never degrades below the
        // previous release.
        let blobs = fetch_needed_blobs(
            library.diagnostics(),
            progress,
            spec,
            catalog,
            ids,
            &extract_dir,
            cancelled,
        );
        if let Err(error) = &blobs {
            if cancelled.load(Ordering::SeqCst) {
                return Err(AppError::custom(CustomErrorCode::PoetrySyncCancelled));
            }
            crate::runtime_log!("poetry file fetch fell back to tarball: {}", error.message);
            // A partial run may have left files behind; the tarball extractor
            // expects an empty root.
            let _ = fs::remove_dir_all(&extract_dir);
            fs::create_dir_all(&extract_dir).map_err(AppError::from)?;
            let archive_path = tmp.join(format!("{source_id}.tar.gz"));
            download_tarball(
                library.diagnostics(),
                progress,
                spec.repo.clone(),
                spec.branch.clone(),
                &archive_path,
                cancelled,
            )?;
            extract_selected(&archive_path, &extract_dir, catalog, ids, cancelled)?;
            let _ = fs::remove_file(&archive_path);
        }

        // Resolved after the download so a slow GitHub API never delays the
        // transfer the user is waiting on. Only used to stamp the installed
        // collections below.
        let sha = resolve_source_sha(library.diagnostics(), catalog, source_id);
        import_extracted_dir(
            library,
            progress,
            &extract_dir,
            ids,
            &|_| sha.clone(),
            cancelled,
        )?;
        let _ = fs::remove_dir_all(&extract_dir);
    }
    Ok(())
}

#[cfg(desktop)]
pub(super) fn download_tarball(
    diagnostics: &Diagnostics,
    progress: &ProgressFn<'_>,
    repo: String,
    branch: String,
    dest: &Path,
    cancelled: &AtomicBool,
) -> AppResult<()> {
    let url = format!("https://codeload.github.com/{repo}/tar.gz/refs/heads/{branch}");
    download_tarball_url(diagnostics, &url, &repo, progress, dest, cancelled)
}

#[cfg(desktop)]
pub(super) fn download_tarball_url(
    diagnostics: &Diagnostics,
    url: &str,
    target: &str,
    progress: &ProgressFn<'_>,
    dest: &Path,
    cancelled: &AtomicBool,
) -> AppResult<()> {
    let client = reqwest::blocking::Client::builder()
        .connect_timeout(std::time::Duration::from_secs(15))
        // codeload has no Accept-Ranges: a dropped connection restarts from
        // zero, so a generous read timeout beats aggressive failure.
        // (no overall timeout: multi-hundred-MB downloads must not be cut off)
        .user_agent(USER_AGENT)
        .build()
        .map_err(AppError::from)?;

    // One automatic retry: transient connect/DNS blips should not force a
    // full restart from the UI.
    let mut last_error: Option<AppError> = None;
    for attempt in 0..2 {
        if cancelled.load(Ordering::SeqCst) {
            return Err(AppError::custom(CustomErrorCode::PoetrySyncCancelled));
        }
        if attempt > 0 {
            std::thread::sleep(std::time::Duration::from_secs(2));
            progress(download_progress(0, None));
        }
        let mut log = diagnostics.begin("poetry", "github_archive", target);
        if let Some(log) = log.as_mut() {
            log.http_request("GET", url, request_headers(), &[]);
        }
        let attempt_result = (|| -> AppResult<()> {
            let mut response = client.get(url).send().map_err(|error| {
                if let Some(log) = log.as_mut() {
                    log.transport_error(&error);
                }
                AppError::from(error).context("download failed")
            })?;
            let status = response.status();
            let content_length = response.content_length();
            if let Some(log) = log.as_mut() {
                log.http_response(status.as_u16(), response_headers(response.headers()));
            }
            if !status.is_success() {
                if let Some(log) = log.as_mut() {
                    log.response_end(DiagnosticBodyEnd::Complete);
                }
                return Err(AppError::external(
                    "http:status",
                    format!("Archive download HTTP {}", status.as_u16()),
                )
                .with_arg("status", status.as_u16()));
            }
            let part_path = dest.with_extension("part");
            // Headers are in, so the total is known: report it now rather
            // than waiting the 256 KiB the streaming loop batches by.
            progress(download_progress(0, content_length));
            match stream_to_file(&mut response, &part_path, progress, cancelled) {
                Ok(done) => {
                    if let Some(log) = log.as_mut() {
                        log.response_omitted_bytes(usize::try_from(done).unwrap_or(usize::MAX));
                        log.response_end(DiagnosticBodyEnd::Complete);
                        log.protocol_event(&serde_json::json!({
                            "bodyCaptured": false,
                            "reason": "archive payload not captured",
                            "downloadedBytes": done,
                            "contentLength": content_length,
                            "attempt": attempt + 1,
                        }));
                    }
                    // Only completed downloads get promoted.
                    fs::rename(&part_path, dest).map_err(AppError::from)
                }
                Err(error) => {
                    if let Some(log) = log.as_mut() {
                        log.response_end(DiagnosticBodyEnd::Interrupted);
                        log.transport_error(&error);
                    }
                    let _ = fs::remove_file(&part_path);
                    Err(error)
                }
            }
        })();
        if let Some(log) = log.as_mut() {
            log.finish(attempt_result.as_ref().err());
        }
        match attempt_result {
            Ok(()) => return Ok(()),
            Err(error) => {
                if cancelled.load(Ordering::SeqCst) {
                    return Err(error);
                }
                last_error = Some(error);
            }
        }
    }
    Err(last_error
        .unwrap_or_else(|| AppError::external("http:request", "All download attempts failed")))
}

#[cfg(desktop)]
fn stream_to_file(
    response: &mut reqwest::blocking::Response,
    part_path: &Path,
    progress: &ProgressFn<'_>,
    cancelled: &AtomicBool,
) -> AppResult<u64> {
    let mut file = fs::File::create(part_path)
        .map_err(|error| AppError::from(error).context("create temp file"))?;
    let mut buffer = [0u8; 64 * 1024];
    let mut done: u64 = 0;
    let mut last_report: u64 = 0;
    loop {
        if cancelled.load(Ordering::SeqCst) {
            return Err(AppError::custom(CustomErrorCode::PoetrySyncCancelled));
        }
        match response.read(&mut buffer) {
            Ok(0) => break,
            Ok(n) => {
                file.write_all(&buffer[..n])
                    .map_err(|error| AppError::from(error).context("write temp file"))?;
                done += n as u64;
                if done - last_report >= 256 * 1024 {
                    last_report = done;
                    progress(download_progress(done, response.content_length()));
                }
            }
            Err(error) if error.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(error) => return Err(AppError::from(error).context("download interrupted")),
        }
    }
    file.sync_all().map_err(AppError::from)?;
    Ok(done)
}
