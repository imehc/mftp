//! GitHub access for the download channels: the blocking client, the commit
//! sha of a source, the repository tree listing, the per-file fetches that let
//! a collection be pulled without its whole source tarball, and the
//! `downloading` progress event both channels report with.
//!
//! Files are fetched from `raw.githubusercontent.com` rather than the blob
//! API: the API allows 60 unauthenticated requests per hour, which cannot
//! cover a single large collection (全宋诗 needs 255 files) and forced every
//! such sync back to the whole tarball.
//!
//! The same file-level channel is used by desktop and mobile builds.

use std::fs;
use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};

use serde_json::{json, Value};

use super::ingest::glob_match;
use crate::core::diagnostics::{DiagnosticBodyEnd, DiagnosticRecorder, Diagnostics};
use crate::error::{AppError, AppResult, CustomErrorCode};
use crate::modules::poetry::catalog::Catalog;
use crate::modules::poetry::catalog::SourceSpec;
use crate::modules::poetry::model::PoetrySyncProgress;

use super::ProgressFn;

pub(super) const USER_AGENT: &str = "mftp-library-sync";

pub(super) fn response_headers(values: &reqwest::header::HeaderMap) -> Vec<(String, Vec<u8>)> {
    crate::core::diagnostics::headers_to_pairs(values)
}

pub(super) fn request_headers() -> Vec<(String, Vec<u8>)> {
    vec![("User-Agent".into(), USER_AGENT.as_bytes().to_vec())]
}

/// Every `downloading` event carries the same shape; only the byte counters
/// vary. Shared by the tarball and blob channels so the UI sees one format.
pub(super) fn download_progress(bytes_done: u64, bytes_total: Option<u64>) -> PoetrySyncProgress {
    PoetrySyncProgress {
        collection_id: "download".into(),
        phase: "downloading".into(),
        bytes_done,
        bytes_total,
        imported: 0,
        total: None,
        error: None,
    }
}

/// Resolve the current commit sha of every source referenced by `ids`.
pub(super) fn fetch_source_sha(
    diagnostics: &Diagnostics,
    catalog: &Catalog,
    source_id: &str,
) -> AppResult<String> {
    let Some(spec) = catalog.sources.get(source_id) else {
        return Err(
            AppError::custom(CustomErrorCode::PoetrySourceUnknown).with_arg("sourceId", source_id)
        );
    };
    let url = format!(
        "https://api.github.com/repos/{}/commits/{}",
        spec.repo, spec.branch
    );
    fetch_source_sha_url(diagnostics, &url, &spec.repo)
}

pub(super) fn fetch_source_sha_url(
    diagnostics: &Diagnostics,
    url: &str,
    target: &str,
) -> AppResult<String> {
    let mut log = diagnostics.begin("poetry", "github_commit", target);
    if let Some(log) = log.as_mut() {
        log.http_request("GET", url, request_headers(), &[]);
    }
    let result = (|| -> AppResult<String> {
        let response = api_client()?.get(url).send().map_err(|error| {
            if let Some(log) = log.as_mut() {
                log.transport_error(&error);
            }
            AppError::from(error).context("fetch upstream sha")
        })?;
        let status = response.status();
        if let Some(log) = log.as_mut() {
            log.http_response(status.as_u16(), response_headers(response.headers()));
        }
        let bytes = response.bytes().map_err(|error| {
            if let Some(log) = log.as_mut() {
                log.transport_error(&error);
                log.response_end(DiagnosticBodyEnd::Interrupted);
            }
            AppError::from(error).context("decode commit info")
        })?;
        if let Some(log) = log.as_mut() {
            log.response_bytes(&bytes);
            log.response_end(DiagnosticBodyEnd::Complete);
        }
        if !status.is_success() {
            return Err(AppError::external(
                "http:status",
                format!("GitHub commit HTTP {}", status.as_u16()),
            )
            .with_arg("status", status.as_u16()));
        }
        let value: Value = serde_json::from_slice(&bytes)
            .map_err(|error| AppError::from(error).context("decode commit info"))?;
        value
            .get("sha")
            .and_then(Value::as_str)
            .map(str::to_string)
            .ok_or_else(|| AppError::custom(CustomErrorCode::PoetryUpstreamResponseInvalid))
    })();
    if let Some(log) = log.as_mut() {
        log.finish(result.as_ref().err());
    }
    result
}

/// Best-effort upstream commit sha; a flaky API must never block importing
/// data that has already been downloaded.
pub(super) fn resolve_source_sha(
    diagnostics: &Diagnostics,
    catalog: &Catalog,
    source_id: &str,
) -> String {
    fetch_source_sha(diagnostics, catalog, source_id).unwrap_or_else(|_| {
        format!(
            "snapshot-{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|duration| duration.as_secs())
                .unwrap_or(0)
        )
    })
}

/// One pooled client for every GitHub API call, so lookups and blob downloads
/// reuse TLS connections instead of handshaking per request.
fn api_client() -> AppResult<reqwest::blocking::Client> {
    static CLIENT: std::sync::OnceLock<reqwest::blocking::Client> = std::sync::OnceLock::new();
    if let Some(client) = CLIENT.get() {
        return Ok(client.clone());
    }
    let client = reqwest::blocking::Client::builder()
        .connect_timeout(std::time::Duration::from_secs(15))
        .timeout(std::time::Duration::from_secs(60))
        .user_agent(USER_AGENT)
        .build()
        .map_err(AppError::from)?;
    Ok(CLIENT.get_or_init(|| client).clone())
}

/// Concurrent blob downloads; small enough to stay polite to the API.
const BLOB_WORKERS: usize = 6;

/// A file entry from the git tree API. `size` is absent for directories.
/// The entry `sha` is unused now that files come from `raw.githubusercontent`
/// by path; serde simply ignores it.
#[derive(serde::Deserialize)]
struct TreeEntry {
    path: String,
    #[serde(rename = "type")]
    kind: String,
    #[serde(default)]
    size: u64,
}

#[derive(serde::Deserialize)]
struct TreeResponse {
    #[serde(default)]
    tree: Vec<TreeEntry>,
    #[serde(default)]
    truncated: bool,
}

/// One request returns every path in the repository, which is what lets us
/// pull only the blobs a collection needs instead of the whole tarball.
fn fetch_source_tree(
    diagnostics: &Diagnostics,
    repo: &str,
    branch: &str,
) -> AppResult<Vec<TreeEntry>> {
    let url = format!("https://api.github.com/repos/{repo}/git/trees/{branch}?recursive=1");
    fetch_source_tree_url(diagnostics, &url, repo)
}

fn fetch_source_tree_url(
    diagnostics: &Diagnostics,
    url: &str,
    target: &str,
) -> AppResult<Vec<TreeEntry>> {
    let mut log = diagnostics.begin("poetry", "github_tree", target);
    if let Some(log) = log.as_mut() {
        log.http_request("GET", url, request_headers(), &[]);
    }
    let result = (|| -> AppResult<Vec<TreeEntry>> {
        let response = api_client()?.get(url).send().map_err(|error| {
            if let Some(log) = log.as_mut() {
                log.transport_error(&error);
            }
            AppError::from(error).context("fetch upstream tree")
        })?;
        let status = response.status();
        if let Some(log) = log.as_mut() {
            log.http_response(status.as_u16(), response_headers(response.headers()));
        }
        let bytes = response.bytes().map_err(|error| {
            if let Some(log) = log.as_mut() {
                log.transport_error(&error);
                log.response_end(DiagnosticBodyEnd::Interrupted);
            }
            AppError::from(error).context("decode tree info")
        })?;
        if let Some(log) = log.as_mut() {
            log.response_bytes(&bytes);
            log.response_end(DiagnosticBodyEnd::Complete);
        }
        if !status.is_success() {
            return Err(AppError::external(
                "http:status",
                format!("GitHub tree HTTP {}", status.as_u16()),
            )
            .with_arg("status", status.as_u16()));
        }
        let response: TreeResponse = serde_json::from_slice(&bytes)
            .map_err(|error| AppError::from(error).context("decode tree info"))?;
        if let Some(log) = log.as_mut() {
            log.protocol_event(&json!({
                "entries": response.tree.len(),
                "truncated": response.truncated,
            }));
        }
        // A truncated listing means we cannot know the full file set safely.
        if response.truncated {
            return Err(AppError::custom(CustomErrorCode::PoetryTreeTruncated));
        }
        Ok(response.tree)
    })();
    if let Some(log) = log.as_mut() {
        log.finish(result.as_ref().err());
    }
    result
}

/// Blobs a collection needs, in a stable order so progress is monotonic.
fn needed_blobs<'a>(
    tree: &'a [TreeEntry],
    catalog: &Catalog,
    ids: &[String],
) -> Vec<&'a TreeEntry> {
    let mut patterns: Vec<&str> = Vec::new();
    for id in ids {
        let Some(spec) = catalog.collection(id) else {
            continue;
        };
        patterns.extend(spec.paths.iter().map(String::as_str));
        if let Some(authors) = &spec.authors_path {
            patterns.push(authors.as_str());
        }
    }
    let mut matched: Vec<&TreeEntry> = tree
        .iter()
        .filter(|entry| {
            entry.kind == "blob"
                && patterns
                    .iter()
                    .any(|pattern| glob_match(pattern, &entry.path))
        })
        .collect();
    matched.sort_by(|a, b| a.path.cmp(&b.path));
    matched
}

fn write_blob(extract_dir: &Path, entry: &TreeEntry, bytes: &[u8]) -> AppResult<()> {
    let rel = Path::new(&entry.path);
    // Upstream listings are data, not instructions: never let one escape the
    // scratch directory.
    if rel.is_absolute()
        || rel
            .components()
            .any(|c| matches!(c, std::path::Component::ParentDir))
    {
        return Err(AppError::custom(CustomErrorCode::PoetryUnsafeTreePath)
            .with_arg("path", entry.path.clone()));
    }
    let target = extract_dir.join(rel);
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(AppError::from)?;
    }
    fs::write(&target, bytes)
        .map_err(|error| AppError::from(error).context(format!("write {}", entry.path)))
}

/// Fetch one file with a single retry, mirroring the tarball's tolerance for
/// transient blips. `raw.githubusercontent.com` serves the bytes directly and
/// is not metered by the 60/hour API quota, so a large collection no longer
/// runs out of requests halfway.
fn fetch_blob(
    client: &reqwest::blocking::Client,
    repo: &str,
    branch: &str,
    entry: &TreeEntry,
    cancelled: &AtomicBool,
    batch_log: &parking_lot::Mutex<Option<DiagnosticRecorder>>,
) -> AppResult<Vec<u8>> {
    let url = format!(
        "https://raw.githubusercontent.com/{repo}/{branch}/{}",
        entry.path
    );
    let mut last_error = None;
    for attempt in 0..2 {
        if cancelled.load(Ordering::SeqCst) {
            return Err(AppError::custom(CustomErrorCode::PoetrySyncCancelled));
        }
        if attempt > 0 {
            std::thread::sleep(std::time::Duration::from_secs(2));
        }
        match client.get(&url).send() {
            Ok(response) => {
                let status = response.status();
                if !status.is_success() {
                    if let Some(log) = batch_log.try_lock().as_mut().and_then(|g| g.as_mut()) {
                        log.protocol_event(&json!({
                            "path": entry.path,
                            "attempt": attempt + 1,
                            "status": status.as_u16(),
                        }));
                    }
                    last_error = Some(
                        AppError::external(
                            "http:status",
                            format!("Poetry file HTTP {}", status.as_u16()),
                        )
                        .with_arg("status", status.as_u16()),
                    );
                    continue;
                }
                match response.bytes() {
                    Ok(bytes) => {
                        if let Some(log) = batch_log.try_lock().as_mut().and_then(|g| g.as_mut()) {
                            log.protocol_event(&json!({
                                "path": entry.path,
                                "attempt": attempt + 1,
                                "status": status.as_u16(),
                                "bytes": bytes.len(),
                            }));
                        }
                        return Ok(bytes.to_vec());
                    }
                    Err(error) => {
                        let safe = error.without_url();
                        if let Some(log) = batch_log.try_lock().as_mut().and_then(|g| g.as_mut()) {
                            log.protocol_event(&json!({
                                "path": entry.path,
                                "attempt": attempt + 1,
                                "error": safe.to_string(),
                            }));
                            if attempt == 1 {
                                log.transport_error(&safe);
                            }
                        }
                        last_error = Some(AppError::from(safe).context("download interrupted"));
                    }
                }
            }
            Err(error) => {
                let safe = error.without_url();
                if let Some(log) = batch_log.try_lock().as_mut().and_then(|g| g.as_mut()) {
                    log.protocol_event(&json!({
                        "path": entry.path,
                        "attempt": attempt + 1,
                        "error": safe.to_string(),
                    }));
                    if attempt == 1 {
                        log.transport_error(&safe);
                    }
                }
                last_error = Some(AppError::from(safe).context("download failed"));
            }
        }
    }
    Err(last_error
        .unwrap_or_else(|| AppError::external("http:request", "All file download attempts failed")))
}

/// Fetch every file the requested collections need into `extract_dir`.
pub(super) fn fetch_needed_blobs(
    diagnostics: &Diagnostics,
    progress: &ProgressFn<'_>,
    spec: &SourceSpec,
    catalog: &Catalog,
    ids: &[String],
    extract_dir: &Path,
    cancelled: &AtomicBool,
) -> AppResult<()> {
    let tree = fetch_source_tree(diagnostics, &spec.repo, &spec.branch)?;
    let needed = needed_blobs(&tree, catalog, ids);
    if needed.is_empty() {
        return Err(AppError::custom(CustomErrorCode::PoetryNoMatchingFiles));
    }

    let client = api_client()?;
    let total: u64 = needed.iter().map(|entry| entry.size).sum();
    let batch_log =
        parking_lot::Mutex::new(diagnostics.begin("poetry", "github_files", &spec.repo));
    if let Some(log) = batch_log.lock().as_mut() {
        log.protocol_event(&json!({
            "repo": spec.repo,
            "branch": spec.branch,
            "fileCount": needed.len(),
            "expectedBytes": total,
        }));
    }
    progress(download_progress(0, Some(total)));
    let next = AtomicUsize::new(0);
    let done = std::sync::Mutex::new(0u64);
    // Set on the first failure so the other workers stop picking up blobs.
    let failed = AtomicBool::new(false);
    let errors = std::sync::Mutex::new(Vec::new());
    std::thread::scope(|scope| {
        for _ in 0..BLOB_WORKERS.min(needed.len()) {
            scope.spawn(|| loop {
                if failed.load(Ordering::SeqCst) {
                    return;
                }
                let Some(entry) = needed.get(next.fetch_add(1, Ordering::SeqCst)) else {
                    return;
                };
                let result = fetch_blob(
                    &client,
                    &spec.repo,
                    &spec.branch,
                    entry,
                    cancelled,
                    &batch_log,
                )
                .and_then(|bytes| write_blob(extract_dir, entry, &bytes).map(|()| bytes.len()));
                match result {
                    Ok(length) => {
                        // Report under the lock so progress never moves backwards.
                        let mut done = done.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
                        *done += length as u64;
                        progress(download_progress(*done, Some(total)));
                    }
                    Err(error) => {
                        failed.store(true, Ordering::SeqCst);
                        if let Ok(mut errors) = errors.lock() {
                            errors.push(error);
                        }
                        return;
                    }
                }
            });
        }
    });
    let downloaded = *done.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    let result = match errors
        .into_inner()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .into_iter()
        .next()
    {
        Some(error) => Err(error),
        None => Ok(()),
    };
    if let Some(log) = batch_log.lock().as_mut() {
        log.protocol_event(&json!({
            "downloadedBytes": downloaded,
            "expectedBytes": total,
            "bodyCaptured": false,
            "reason": "file payloads not captured",
        }));
        log.finish(result.as_ref().err());
    }
    result
}

#[cfg(test)]
#[path = "github_tests.rs"]
mod tests;
