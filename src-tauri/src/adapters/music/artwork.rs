use crate::core::diagnostics::{DiagnosticBodyEnd, Diagnostics};
use crate::error::AppError;
use reqwest::header::{HeaderMap, HeaderValue, REFERER, USER_AGENT};
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::Read,
    path::{Path, PathBuf},
    time::Duration,
};
use url::Url;

const MAX_COVER_BYTES: usize = 5 * 1024 * 1024;
const MAX_CACHED_COVERS: usize = 80;
const BILIBILI_REFERER: &str = "https://www.bilibili.com/";
const BILIBILI_UA: &str = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

fn cover_path_for(covers_dir: &Path, artwork_url: &str) -> Option<PathBuf> {
    let url = Url::parse(artwork_url).ok()?;
    if url.scheme() != "https" {
        return None;
    }
    let digest = Sha256::digest(artwork_url.as_bytes());
    Some(covers_dir.join(format!("{}.jpg", crate::core::hex::encode_hex(&digest))))
}

/// Returns the local cached JPEG path for a track cover if already stored,
/// or resolves an internal `local-cover:<sha256>.jpg` custom downloaded cover.
pub(super) fn cached_cover(covers_dir: &Path, artwork_url: &str) -> Option<PathBuf> {
    if let Some(name) = artwork_url.strip_prefix("local-cover:") {
        let valid_stem = name
            .strip_suffix(".jpg")
            .filter(|s| {
                s.len() == 64
                    && s.bytes()
                        .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
            })
            .is_some();
        if !valid_stem {
            return None;
        }
        let path = covers_dir.parent()?.join("custom-covers").join(name);
        let meta = fs::metadata(&path).ok()?;
        return (meta.is_file() && meta.len() > 0).then_some(path);
    }
    let path = cover_path_for(covers_dir, artwork_url)?;
    let meta = fs::metadata(&path).ok()?;
    (meta.is_file() && meta.len() > 0).then_some(path)
}

fn cover_client() -> Option<&'static reqwest::blocking::Client> {
    static CLIENT: std::sync::OnceLock<Option<reqwest::blocking::Client>> =
        std::sync::OnceLock::new();
    CLIENT
        .get_or_init(|| {
            let mut headers = HeaderMap::new();
            headers.insert(REFERER, HeaderValue::from_static(BILIBILI_REFERER));
            headers.insert(USER_AGENT, HeaderValue::from_static(BILIBILI_UA));
            reqwest::blocking::Client::builder()
                .default_headers(headers)
                .redirect(reqwest::redirect::Policy::none())
                .timeout(Duration::from_secs(6))
                .build()
                .ok()
        })
        .as_ref()
}

/// Downloads, validates, normalizes to JPEG (so WebP covers work universally on
/// macOS/Windows/Linux OS media controls), and caches the cover locally.
pub(super) fn fetch_and_cache_cover(
    covers_dir: &Path,
    artwork_url: &str,
    diagnostics: &Diagnostics,
) -> Option<PathBuf> {
    let target = cover_path_for(covers_dir, artwork_url)?;
    if let Ok(meta) = fs::metadata(&target) {
        if meta.is_file() && meta.len() > 0 {
            return Some(target);
        }
    }
    let client = cover_client()?;
    let mut log = diagnostics.begin("music", "cover_cache", artwork_url);
    if let Some(log) = log.as_mut() {
        log.http_request(
            "GET",
            artwork_url,
            vec![
                ("Referer".into(), BILIBILI_REFERER.as_bytes().to_vec()),
                ("User-Agent".into(), BILIBILI_UA.as_bytes().to_vec()),
            ],
            &[],
        );
    }
    let bytes = match (|| -> Result<Vec<u8>, AppError> {
        let response = client.get(artwork_url).send().map_err(|error| {
            if let Some(log) = log.as_mut() {
                log.transport_error(&error);
            }
            AppError::external("music:cover_network", error.without_url().to_string())
        })?;
        let status = response.status();
        if let Some(log) = log.as_mut() {
            log.http_response(
                status.as_u16(),
                crate::core::diagnostics::headers_to_pairs(response.headers()),
            );
        }
        if !status.is_success() {
            if let Some(log) = log.as_mut() {
                log.response_end(DiagnosticBodyEnd::Complete);
            }
            return Err(AppError::external(
                "music:cover_network",
                format!("Cover fetch returned HTTP {}", status.as_u16()),
            )
            .with_arg("status", status.as_u16()));
        }
        let mut bytes = Vec::new();
        response
            .take((MAX_COVER_BYTES + 1) as u64)
            .read_to_end(&mut bytes)
            .map_err(|error| {
                if let Some(log) = log.as_mut() {
                    log.transport_error(&error);
                    log.response_end(DiagnosticBodyEnd::Interrupted);
                }
                AppError::external("music:cover_network", error.to_string())
            })?;
        if let Some(log) = log.as_mut() {
            log.response_omitted_bytes(bytes.len());
            log.response_end(DiagnosticBodyEnd::Complete);
            log.protocol_event(&serde_json::json!({
                "bodyCaptured": false,
                "reason": "image payload not captured",
                "bytes": bytes.len(),
            }));
        }
        if bytes.is_empty() || bytes.len() > MAX_COVER_BYTES {
            return Err(AppError::external(
                "music:cover_invalid",
                "Cover image size is invalid",
            ));
        }
        Ok(bytes)
    })() {
        Ok(bytes) => {
            if let Some(log) = log.as_mut() {
                log.finish(None);
            }
            bytes
        }
        Err(error) => {
            if let Some(log) = log.as_mut() {
                log.finish(Some(&error));
            }
            return None;
        }
    };
    // Decode with explicit dimension and allocation limits to reject decompression bombs,
    // then normalize to JPEG so WebP covers render cleanly in macOS/Windows SMTC.
    let img = decode_cover_image(&bytes)?;
    let resized = if img.width() > 600 || img.height() > 600 {
        img.thumbnail(600, 600)
    } else {
        img
    };
    fs::create_dir_all(covers_dir).ok()?;
    let tmp = target.with_file_name(format!(".cover-{}.jpg.tmp", uuid::Uuid::new_v4()));
    let mut file = fs::File::create(&tmp).ok()?;
    if resized
        .to_rgb8()
        .write_to(&mut file, image::ImageFormat::Jpeg)
        .is_err()
    {
        let _ = fs::remove_file(&tmp);
        return None;
    }
    drop(file);
    if fs::rename(&tmp, &target).is_err() {
        let _ = fs::remove_file(&tmp);
        return None;
    }
    prune_old_covers(covers_dir);
    Some(target)
}

const MAX_COVER_EDGE: u32 = 8_192;
const MAX_COVER_DECODE_ALLOC: u64 = 64 * 1024 * 1024;

fn decode_cover_image(bytes: &[u8]) -> Option<image::DynamicImage> {
    let mut reader = image::ImageReader::new(std::io::Cursor::new(bytes))
        .with_guessed_format()
        .ok()?;
    let mut limits = image::Limits::default();
    limits.max_image_width = Some(MAX_COVER_EDGE);
    limits.max_image_height = Some(MAX_COVER_EDGE);
    limits.max_alloc = Some(MAX_COVER_DECODE_ALLOC);
    reader.limits(limits);
    reader.decode().ok()
}

fn prune_old_covers(covers_dir: &Path) {
    let Ok(entries) = fs::read_dir(covers_dir) else {
        return;
    };
    let mut files: Vec<(PathBuf, std::time::SystemTime)> = entries
        .flatten()
        .filter_map(|entry| {
            let meta = entry.metadata().ok()?;
            if !meta.is_file() {
                return None;
            }
            let modified = meta.modified().unwrap_or(std::time::SystemTime::UNIX_EPOCH);
            Some((entry.path(), modified))
        })
        .collect();
    if files.len() <= MAX_CACHED_COVERS {
        return;
    }
    files.sort_by_key(|(_, modified)| *modified);
    let excess = files.len() - MAX_CACHED_COVERS;
    for (path, _) in files.into_iter().take(excess) {
        let _ = fs::remove_file(path);
    }
}

/// Formats a local cover path to match souvlaki 0.8.3's platform-specific parser:
/// - macOS / Linux MPRIS require standard percent-encoded `file:///...` URIs
///   (macOS `NSURL(string:)` fails on spaces like `Application Support`).
/// - Windows souvlaki strips `"file://"` directly and passes the remainder to
///   WinRT `StorageFile::GetFileFromPathAsync`, which requires a native path.
#[cfg_attr(target_os = "macos", allow(dead_code))]
pub(super) fn format_souvlaki_cover_url(path: &Path) -> Option<String> {
    #[cfg(target_os = "windows")]
    {
        let raw = path.to_string_lossy();
        (!raw.is_empty()).then(|| format!("file://{raw}"))
    }
    #[cfg(not(target_os = "windows"))]
    {
        Url::from_file_path(path).ok().map(String::from)
    }
}

type CoverJob = (u32, String, crate::core::operations::OperationLease);

/// Single-slot background cover fetcher: rapid track skipping replaces pending
/// work instead of spawning unbounded threads, and Drop joins the worker cleanly.
pub(super) struct CoverFetcher {
    slot: std::sync::Arc<(parking_lot::Mutex<Option<CoverJob>>, parking_lot::Condvar)>,
    stop: std::sync::Arc<std::sync::atomic::AtomicBool>,
    worker: Option<std::thread::JoinHandle<()>>,
}

impl CoverFetcher {
    pub(super) fn start(
        covers_dir: PathBuf,
        current_gen: std::sync::Arc<std::sync::atomic::AtomicU32>,
        diagnostics: std::sync::Arc<Diagnostics>,
        on_ready: impl Fn(u32, PathBuf) + Send + 'static,
    ) -> Option<Self> {
        let slot = std::sync::Arc::new((
            parking_lot::Mutex::new(None::<CoverJob>),
            parking_lot::Condvar::new(),
        ));
        let stop = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
        let worker_slot = slot.clone();
        let worker_stop = stop.clone();
        let handle = std::thread::Builder::new()
            .name("music-cover".into())
            .spawn(move || loop {
                let job = {
                    let mut guard = worker_slot.0.lock();
                    while guard.is_none() && !worker_stop.load(std::sync::atomic::Ordering::Acquire)
                    {
                        worker_slot.1.wait(&mut guard);
                    }
                    if worker_stop.load(std::sync::atomic::Ordering::Acquire) {
                        return;
                    }
                    guard.take()
                };
                let Some((gen_id, url, _lease)) = job else {
                    continue;
                };
                if current_gen.load(std::sync::atomic::Ordering::Acquire) != gen_id {
                    continue;
                }
                if let Some(path) = fetch_and_cache_cover(&covers_dir, &url, &diagnostics) {
                    if current_gen.load(std::sync::atomic::Ordering::Acquire) == gen_id {
                        on_ready(gen_id, path);
                    }
                }
            })
            .ok()?;
        Some(Self {
            slot,
            stop,
            worker: Some(handle),
        })
    }

    pub(super) fn request(
        &self,
        generation: u32,
        artwork_url: String,
        lease: crate::core::operations::OperationLease,
    ) {
        *self.slot.0.lock() = Some((generation, artwork_url, lease));
        self.slot.1.notify_one();
    }
}

impl Drop for CoverFetcher {
    fn drop(&mut self) {
        self.stop.store(true, std::sync::atomic::Ordering::Release);
        *self.slot.0.lock() = None;
        self.slot.1.notify_all();
        if let Some(handle) = self.worker.take() {
            let _ = handle.join();
        }
    }
}
