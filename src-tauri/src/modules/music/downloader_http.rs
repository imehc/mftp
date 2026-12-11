use super::super::{
    assets::MAX_AUDIO_BYTES,
    bilibili::{network, Bilibili, REFERER, USER_AGENT},
    model::{MusicStream, MusicTrack},
};
use crate::{
    core::{
        activity::{ActivitySink, OperationContext},
        diagnostics::{DiagnosticBodyEnd, Diagnostics},
    },
    error::{AppError, AppResult},
};
use reqwest::blocking::Client;
use std::{
    fs::{self, File},
    io::{Read, Write},
    path::Path,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
    time::{Duration, Instant},
};

const PROGRESS_INTERVAL: Duration = Duration::from_millis(200);
const PROGRESS_BYTES_STEP: u64 = 256 * 1024;

pub(crate) trait AudioFetcher: Send + Sync {
    fn resolve(&self, track: &MusicTrack) -> AppResult<(MusicTrack, MusicStream)>;
    fn download_to_part(
        &self,
        stream: &MusicStream,
        part: &Path,
        cancel: &AtomicBool,
        on_progress: &mut dyn FnMut(u64, Option<u64>),
    ) -> AppResult<u64>;
}

pub(super) struct BilibiliFetcher {
    source: Bilibili,
    client: Client,
    diagnostics: Arc<Diagnostics>,
    activity: Arc<dyn ActivitySink>,
}

impl BilibiliFetcher {
    pub(super) fn new(
        source: Bilibili,
        diagnostics: Arc<Diagnostics>,
        activity: Arc<dyn ActivitySink>,
    ) -> AppResult<Self> {
        let client = Client::builder()
            .user_agent(USER_AGENT)
            .connect_timeout(Duration::from_secs(8))
            .timeout(Duration::from_secs(300))
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .map_err(network)?;
        Ok(Self {
            source,
            client,
            diagnostics,
            activity,
        })
    }
}

impl AudioFetcher for BilibiliFetcher {
    fn resolve(&self, track: &MusicTrack) -> AppResult<(MusicTrack, MusicStream)> {
        self.source.resolve(track)
    }

    fn download_to_part(
        &self,
        stream: &MusicStream,
        part: &Path,
        cancel: &AtomicBool,
        on_progress: &mut dyn FnMut(u64, Option<u64>),
    ) -> AppResult<u64> {
        let urls: Vec<&str> = std::iter::once(stream.url.as_str())
            .chain(stream.backups.iter().map(String::as_str))
            .filter(|url| !url.is_empty())
            .collect();
        if urls.is_empty() {
            return Err(AppError::external(
                "music:stream",
                "No downloadable audio mirror",
            ));
        }
        let mut last_error = AppError::external("music:stream", "No downloadable audio mirror");
        for url in urls {
            if cancel.load(Ordering::Acquire) {
                return Err(AppError::external(
                    "music:cancelled",
                    "Audio download cancelled",
                ));
            }
            let mut log = self
                .diagnostics
                .begin("music", "audioDownload", "bilibili");
            let mut context = OperationContext::new("music", "audioDownload", "bilibili");
            context.operation_id = log.as_ref().map(|entry| entry.id().to_owned());
            if let Some(log) = &mut log {
                log.add_secret(url);
                log.http_request(
                    "GET",
                    url,
                    vec![
                        ("Referer".into(), REFERER.as_bytes().to_vec()),
                        ("User-Agent".into(), USER_AGENT.as_bytes().to_vec()),
                    ],
                    &[],
                );
            }
            let attempt = (|| -> AppResult<u64> {
                let mut response = self
                    .client
                    .get(url)
                    .header("Referer", REFERER)
                    .send()
                    .map_err(|err| {
                        if let Some(log) = &mut log {
                            log.transport_error(&err);
                        }
                        network(err)
                    })?;
                if let Some(log) = &mut log {
                    log.http_response(
                        response.status().as_u16(),
                        response
                            .headers()
                            .iter()
                            .map(|(k, v)| (k.as_str().into(), v.as_bytes().to_vec()))
                            .collect(),
                    );
                }
                if !response.status().is_success() {
                    return Err(AppError::external(
                        "music:stream",
                        "Audio download server rejected request",
                    )
                    .with_arg("status", response.status().as_u16()));
                }
                let expected = response.content_length();
                if expected.is_some_and(|len| len == 0 || len > MAX_AUDIO_BYTES) {
                    return Err(AppError::external(
                        "music:download",
                        "Audio file exceeds maximum supported size",
                    ));
                }
                let mut file = File::create(part)?;
                let mut buf = [0u8; 64 * 1024];
                let mut written = 0u64;
                let mut last_notified = Instant::now();
                let mut last_notified_bytes = 0u64;
                loop {
                    if cancel.load(Ordering::Acquire) {
                        return Err(AppError::external(
                            "music:cancelled",
                            "Audio download cancelled",
                        ));
                    }
                    let count = response.read(&mut buf)?;
                    if count == 0 {
                        break;
                    }
                    written = written.saturating_add(count as u64);
                    if written > MAX_AUDIO_BYTES {
                        return Err(AppError::external(
                            "music:download",
                            "Audio file exceeds maximum supported size",
                        ));
                    }
                    file.write_all(&buf[..count])?;
                    if last_notified.elapsed() >= PROGRESS_INTERVAL
                        || written.saturating_sub(last_notified_bytes) >= PROGRESS_BYTES_STEP
                    {
                        on_progress(written, expected);
                        last_notified = Instant::now();
                        last_notified_bytes = written;
                    }
                }
                if written == 0 || expected.is_some_and(|len| written != len) {
                    return Err(AppError::external(
                        "music:download",
                        "Downloaded audio file is incomplete",
                    ));
                }
                file.sync_all()?;
                if let Some(log) = &mut log {
                    log.response_omitted_bytes(written as usize);
                    log.response_end(DiagnosticBodyEnd::Complete);
                }
                Ok(written)
            })();
            if let Some(log) = &mut log {
                log.finish(attempt.as_ref().err());
            }
            if let Err(error) = self.activity.record(&context, attempt.as_ref().err()) {
                crate::runtime_log!("Music download activity log failed: {}", error.code);
            }
            match attempt {
                Ok(size) => return Ok(size),
                Err(error) => {
                    let _ = fs::remove_file(part);
                    if error.code == "music:cancelled" {
                        return Err(error);
                    }
                    last_error = error;
                }
            }
        }
        Err(last_error)
    }
}
