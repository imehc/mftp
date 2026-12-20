//! Android APK transfer. Only a verified, complete file gets an .apk name.

use super::commands::AndroidUpdateDownloadInput;
use super::model::{AndroidUpdateDownload, AndroidUpdateProgress};
use crate::core::diagnostics::{context, headers_to_pairs, DiagnosticBodyEnd, Diagnostics};
use crate::error::{AppError, AppResult};
use reqwest::blocking::{Client, Response};
use reqwest::header::{
    ACCEPT_ENCODING, CONTENT_ENCODING, CONTENT_RANGE, LOCATION, RANGE, USER_AGENT,
};
use reqwest::{StatusCode, Url};
use sha2::{Digest, Sha256};
use std::fs::{self, File, OpenOptions};
use std::io::{ErrorKind, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

const MAX_APK_BYTES: u64 = 512 * 1024 * 1024;

fn failure(message: impl Into<String>) -> AppError {
    AppError::external("updater:download_failed", message)
}

fn allowed(url: &Url) -> bool {
    url.scheme() == "https" && url.username().is_empty() && url.password().is_none()
}

fn valid_digest(value: &str) -> bool {
    value.len() == 64 && value.bytes().all(|ch| ch.is_ascii_hexdigit())
}

pub(super) fn validate(input: &AndroidUpdateDownloadInput) -> AppResult<()> {
    if !Url::parse(&input.url).is_ok_and(|url| allowed(&url))
        || !(1..=MAX_APK_BYTES).contains(&input.size)
        || input.version_code == 0
        || !valid_digest(&input.sha256)
    {
        return Err(failure("Android update download parameters are invalid"));
    }
    Ok(())
}

fn part_path(dir: &Path, version: u64, sha256: &str, size: u64) -> PathBuf {
    dir.join(format!(
        "update-{version}-{}-{size}.part",
        sha256.to_ascii_lowercase()
    ))
}

fn file_size(path: &Path) -> AppResult<Option<u64>> {
    match fs::symlink_metadata(path) {
        Ok(meta) if meta.is_file() => Ok(Some(meta.len())),
        Ok(_) => Err(failure("Invalid update cache entry")),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error.into()),
    }
}

pub(super) fn resume_bytes(dir: &Path, version: u64, sha256: &str, size: u64) -> AppResult<u64> {
    Ok(file_size(&part_path(dir, version, sha256, size))?
        .filter(|&len| len <= size)
        .unwrap_or_default())
}

fn cached_version(path: &Path) -> Option<u64> {
    let name = path.file_stem()?.to_str()?.strip_prefix("update-")?;
    let (version, suffix) = name.split_once('-')?;
    let digest = match path.extension()?.to_str()? {
        "apk" => suffix,
        "part" => {
            let (digest, size) = suffix.split_once('-')?;
            size.parse::<u64>().ok()?;
            digest
        }
        _ => return None,
    };
    if !valid_digest(digest) {
        return None;
    }
    version.parse().ok()
}

fn prune_downloads(dir: &Path, remove: impl Fn(&Path, u64) -> bool) -> AppResult<()> {
    for entry in fs::read_dir(dir)? {
        let path = entry?.path();
        if cached_version(&path).is_some_and(|version| remove(&path, version)) {
            if let Err(error) = fs::remove_file(path) {
                if error.kind() != ErrorKind::NotFound {
                    context::event(
                        &serde_json::json!({ "stage": "cache_cleanup", "error": error.to_string() }),
                    );
                }
            }
        }
    }
    Ok(())
}

// Android may terminate the updating process before it receives the install result.
pub(super) fn prune_installed(dir: &Path, current_version: u64) -> AppResult<()> {
    prune_downloads(dir, |_, version| version <= current_version)
}

struct Transfer<'a> {
    input: &'a AndroidUpdateDownloadInput,
    part: PathBuf,
    cancel: &'a AtomicBool,
    emit: &'a mut dyn FnMut(AndroidUpdateProgress),
}

pub(super) fn fetch(
    dir: &Path,
    diagnostics: &Diagnostics,
    correlation: Option<&str>,
    input: &AndroidUpdateDownloadInput,
    cancel: &AtomicBool,
    mut emit: impl FnMut(AndroidUpdateProgress),
) -> AppResult<AndroidUpdateDownload> {
    let apk = dir.join(format!(
        "update-{}-{}.apk",
        input.version_code,
        input.sha256.to_ascii_lowercase()
    ));
    let part = part_path(dir, input.version_code, &input.sha256, input.size);
    prune_downloads(dir, |path, _| path != apk && path != part)?;
    let mut transfer = Transfer {
        input,
        part,
        cancel,
        emit: &mut emit,
    };
    if let Err(error) = transfer.run(&apk, diagnostics, correlation) {
        if error.code == "updater:download_cancelled" {
            if file_size(&transfer.part)?.is_some() {
                fs::remove_file(&transfer.part)?;
            }
        } else if let Some(bytes) =
            file_size(&transfer.part)?.filter(|&len| len > 0 && len <= input.size)
        {
            return Err(error.with_arg("resumeBytes", bytes));
        }
        return Err(error);
    }
    Ok(AndroidUpdateDownload {
        path: apk.to_string_lossy().into_owned(),
        downloaded: input.size,
        total: input.size,
        version_code: input.version_code,
    })
}

impl Transfer<'_> {
    fn check_cancelled(&self) -> AppResult<()> {
        if self.cancel.load(Ordering::Relaxed) {
            return Err(AppError::external(
                "updater:download_cancelled",
                "Android update download was cancelled",
            ));
        }
        Ok(())
    }

    fn progress(&mut self, phase: &str, downloaded: u64) {
        (self.emit)(AndroidUpdateProgress {
            phase: phase.into(),
            downloaded,
            total: self.input.size,
        });
    }

    fn verified(&mut self, path: &Path) -> AppResult<bool> {
        self.progress("verifying", self.input.size);
        let mut file = File::open(path)?;
        let mut hasher = Sha256::new();
        let mut buffer = [0u8; 64 * 1024];
        let mut length = 0u64;
        loop {
            self.check_cancelled()?;
            let count = file.read(&mut buffer)?;
            if count == 0 {
                break;
            }
            length += count as u64;
            if length > self.input.size {
                return Ok(false);
            }
            hasher.update(&buffer[..count]);
        }
        Ok(length == self.input.size
            && crate::core::hex::encode_hex(&hasher.finalize())
                .eq_ignore_ascii_case(&self.input.sha256))
    }

    fn run(
        &mut self,
        apk: &Path,
        diagnostics: &Diagnostics,
        correlation: Option<&str>,
    ) -> AppResult<()> {
        let size = self.input.size;
        if let Some(len) = file_size(apk)? {
            if len == size && self.verified(apk)? {
                context::event(
                    &serde_json::json!({ "stage": "cache_hit", "size": size, "versionCode": self.input.version_code }),
                );
                return Ok(());
            }
            fs::remove_file(apk)?;
        }
        let mut offset = file_size(&self.part)?.unwrap_or_default();
        if offset > size {
            fs::remove_file(&self.part)?;
            offset = 0;
        }
        if offset < size {
            self.progress("connecting", offset);
            self.receive(diagnostics, correlation, offset)?;
        }
        // Re-read the full file, including the prefix retained by a previous process.
        let part = self.part.clone();
        if !self.verified(&part)? {
            fs::remove_file(&part)?;
            return Err(failure("APK SHA-256 or size does not match manifest"));
        }
        self.check_cancelled()?;
        fs::rename(part, apk)?;
        context::event(
            &serde_json::json!({ "stage": "verified", "size": size, "sha256Verified": true }),
        );
        Ok(())
    }

    fn receive(
        &mut self,
        diagnostics: &Diagnostics,
        correlation: Option<&str>,
        mut offset: u64,
    ) -> AppResult<()> {
        let builder = Client::builder()
            .connect_timeout(Duration::from_secs(15))
            .timeout(Duration::from_secs(30 * 60))
            .redirect(reqwest::redirect::Policy::none())
            .retry(reqwest::retry::never())
            .no_gzip();
        #[cfg(test)]
        let builder = builder.no_proxy();
        let client = builder.build().map_err(transport_failure)?;
        let origin = Url::parse(&self.input.url).map_err(|_| failure("Invalid APK URL"))?;
        let mut url = origin.clone();
        let mut redirects = 0;
        let mut first = true;
        loop {
            self.check_cancelled()?;
            let step = if first {
                first = false;
                self.request(&client, &url, offset, redirects)?
            } else {
                let mut log = diagnostics.begin("updater", "android_download", url.as_str());
                if let (Some(log), Some(id)) = (&mut log, correlation) {
                    log.correlation(id);
                }
                context::run(log, || self.request(&client, &url, offset, redirects))?
            };
            match step {
                Step::Done => return Ok(()),
                Step::Redirect(next) => {
                    url = next;
                    redirects += 1;
                }
                Step::RetryFull => {
                    // Only a nonzero offset can trigger this fallback, so retry at most once.
                    offset = 0;
                    url = origin.clone();
                    redirects = 0;
                }
            }
        }
    }

    fn request(
        &mut self,
        client: &Client,
        url: &Url,
        offset: u64,
        redirects: u8,
    ) -> AppResult<Step> {
        let mut request = client
            .get(url.clone())
            .header(USER_AGENT, "mftp-android-updater")
            .header(ACCEPT_ENCODING, "identity");
        if offset > 0 {
            request = request.header(RANGE, format!("bytes={offset}-"));
        }
        let request = request.build().map_err(transport_failure)?;
        context::record(|log| {
            log.http_request(
                "GET",
                url.as_str(),
                headers_to_pairs(request.headers()),
                &[],
            )
        });
        let response = client.execute(request).map_err(transport_failure)?;
        let status = response.status();
        context::record(|log| {
            log.http_response(status.as_u16(), headers_to_pairs(response.headers()))
        });
        context::event(
            &serde_json::json!({ "bodyCaptured": false, "reason": "APK response not captured", "requestedOffset": offset }),
        );
        let result = self.handle(response, url, offset, redirects);
        context::record(|log| {
            log.response_end(if result.is_ok() {
                DiagnosticBodyEnd::Complete
            } else {
                DiagnosticBodyEnd::Interrupted
            })
        });
        result
    }

    fn handle(
        &mut self,
        response: Response,
        url: &Url,
        offset: u64,
        redirects: u8,
    ) -> AppResult<Step> {
        let status = response.status();
        if status.is_redirection() {
            let next = response
                .headers()
                .get(LOCATION)
                .and_then(|h| h.to_str().ok())
                .and_then(|value| url.join(value).ok())
                .filter(|next| allowed(next) && redirects < 5)
                .ok_or_else(|| failure("Invalid or disallowed APK redirect"))?;
            return Ok(Step::Redirect(next));
        }
        let size = self.input.size;
        let start = match status {
            StatusCode::OK if !response.headers().contains_key(CONTENT_RANGE) => 0,
            StatusCode::PARTIAL_CONTENT if offset > 0 => {
                let expected = format!("bytes {offset}-{}/{size}", size - 1);
                let range = response
                    .headers()
                    .get(CONTENT_RANGE)
                    .and_then(|h| h.to_str().ok());
                if range != Some(expected.as_str())
                    || response
                        .content_length()
                        .is_some_and(|len| len != size - offset)
                {
                    return Ok(Step::RetryFull);
                }
                offset
            }
            StatusCode::RANGE_NOT_SATISFIABLE if offset > 0 => return Ok(Step::RetryFull),
            _ => return Err(failure(format!("Unexpected APK response: HTTP {status}"))),
        };
        if response
            .content_length()
            .is_some_and(|len| len != size - start)
            || response
                .headers()
                .get(CONTENT_ENCODING)
                .is_some_and(|value| !value.as_bytes().eq_ignore_ascii_case(b"identity"))
        {
            return Err(failure(
                "APK response size or encoding does not match manifest",
            ));
        }
        self.write_body(response, start)?;
        Ok(Step::Done)
    }

    fn write_body(&mut self, mut response: Response, mut downloaded: u64) -> AppResult<()> {
        self.check_cancelled()?;
        let mut file = if downloaded == 0 {
            File::create(&self.part)?
        } else {
            let file = OpenOptions::new().append(true).open(&self.part)?;
            if file.metadata()?.len() != downloaded {
                return Err(failure("Partial download changed during the request"));
            }
            file
        };
        self.progress("downloading", downloaded);
        let mut buffer = [0u8; 64 * 1024];
        loop {
            self.check_cancelled()?;
            let read = response.read(&mut buffer).map_err(|error| {
                context::record(|log| log.transport_error(&error));
                failure(format!("APK response interrupted: {}", error.kind()))
            })?;
            if read == 0 {
                break;
            }
            downloaded += read as u64;
            if downloaded > self.input.size {
                drop(file);
                fs::remove_file(&self.part)?;
                return Err(failure("APK size exceeds manifest"));
            }
            file.write_all(&buffer[..read])?;
            context::record(|log| {
                log.response_omitted_bytes(read);
                log.progress("download", downloaded, Some(self.input.size));
            });
            self.progress("downloading", downloaded);
        }
        file.flush()?;
        if downloaded != self.input.size {
            return Err(failure("Incomplete APK response"));
        }
        Ok(())
    }
}

enum Step {
    Done,
    Redirect(Url),
    RetryFull,
}

fn transport_failure(error: reqwest::Error) -> AppError {
    let error = error.without_url();
    context::record(|log| log.transport_error(&error));
    failure(error.to_string())
}

#[cfg(test)]
#[path = "download_tests.rs"]
mod tests;
