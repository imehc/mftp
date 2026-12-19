use crate::modules::music::bilibili::{network, REFERER, USER_AGENT};
use crate::{
    core::{
        activity::{ActivitySink, OperationContext},
        diagnostics::{DiagnosticBodyEnd, Diagnostics},
    },
    error::{AppError, AppResult},
};
use reqwest::blocking::Client;
use std::{
    io::{self, Read, Seek, SeekFrom},
    sync::{
        atomic::{AtomicU32, Ordering},
        Arc,
    },
    time::Duration,
};

/// Reads bounded HTTP ranges on the decoder thread, never the audio callback.
pub(super) struct RangeReader {
    client: Client,
    urls: Vec<String>,
    position: u64,
    length: u64,
    buffer: Vec<u8>,
    start: u64,
    generation: u32,
    current: Arc<AtomicU32>,
    diagnostics: Arc<Diagnostics>,
    activity: Arc<dyn ActivitySink>,
}

fn shared_range_client() -> AppResult<Client> {
    static CLIENT: std::sync::OnceLock<Option<Client>> = std::sync::OnceLock::new();
    CLIENT
        .get_or_init(|| {
            Client::builder()
                .user_agent(USER_AGENT)
                .connect_timeout(Duration::from_secs(5))
                .timeout(Duration::from_secs(12))
                .redirect(reqwest::redirect::Policy::none())
                .build()
                .ok()
        })
        .clone()
        .ok_or_else(|| AppError::external("music:network", "Failed to initialize audio client"))
}

impl RangeReader {
    pub(super) fn new(
        urls: Vec<String>,
        generation: u32,
        current: Arc<AtomicU32>,
        diagnostics: Arc<Diagnostics>,
        activity: Arc<dyn ActivitySink>,
    ) -> AppResult<Self> {
        let client = shared_range_client()?;
        let mut reader = Self {
            client,
            urls,
            position: 0,
            length: 0,
            buffer: vec![],
            start: 0,
            generation,
            current,
            diagnostics,
            activity,
        };
        reader.fetch()?;
        Ok(reader)
    }

    pub(super) fn length(&self) -> u64 {
        self.length
    }

    fn fetch(&mut self) -> AppResult<()> {
        let mut last = AppError::external("music:stream", "No playable audio mirror");
        for url in &self.urls {
            if self.current.load(Ordering::Acquire) != self.generation {
                return Err(AppError::external(
                    "music:cancelled",
                    "Audio read cancelled",
                ));
            }
            let mut log = self.diagnostics.begin("music", "audioRange", "bilibili");
            let mut context = OperationContext::new("music", "audioRange", "bilibili");
            context.operation_id = log.as_ref().map(|l| l.id().to_owned());
            let range = format!(
                "bytes={}-{}",
                self.position,
                self.position.saturating_add(256 * 1024 - 1)
            );
            let headers = vec![
                ("Referer".into(), REFERER.as_bytes().to_vec()),
                ("User-Agent".into(), USER_AGENT.as_bytes().to_vec()),
                ("Range".into(), range.as_bytes().to_vec()),
            ];
            if let Some(log) = &mut log {
                log.add_secret(url);
                log.http_request("GET", url, headers, &[]);
            }
            let result = (|| {
                let mut response = self
                    .client
                    .get(url)
                    .header("Referer", REFERER)
                    .header("Range", &range)
                    .send()
                    .map_err(|e| {
                        if let Some(log) = &mut log {
                            log.transport_error(&e);
                        }
                        network(e)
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
                if response.status().as_u16() != 206 {
                    return Err(AppError::external(
                        "music:stream",
                        "Audio server rejected range request",
                    )
                    .with_arg("status", response.status().as_u16()));
                }
                let raw = response
                    .headers()
                    .get("content-range")
                    .and_then(|v| v.to_str().ok())
                    .ok_or_else(|| {
                        AppError::external("music:stream", "Missing audio Content-Range")
                    })?;
                let (start, length) = parse_range(raw).ok_or_else(|| {
                    AppError::external("music:stream", "Invalid audio Content-Range")
                })?;
                if start != self.position
                    || (self.length != 0 && self.length != length)
                    || length > 512 * 1024 * 1024
                {
                    return Err(AppError::external(
                        "music:stream",
                        "Inconsistent audio range",
                    ));
                }
                let mut bytes = Vec::new();
                response
                    .by_ref()
                    .take(256 * 1024 + 1)
                    .read_to_end(&mut bytes)?;
                if bytes.is_empty() || bytes.len() > 256 * 1024 {
                    return Err(AppError::external(
                        "music:stream",
                        "Invalid audio range length",
                    ));
                }
                if let Some(log) = &mut log {
                    log.response_omitted_bytes(bytes.len());
                    log.response_end(DiagnosticBodyEnd::Complete);
                }
                Ok((length, bytes))
            })();
            if let Some(log) = &mut log {
                log.finish(result.as_ref().err());
            }
            if let Err(error) = self.activity.record(&context, result.as_ref().err()) {
                crate::runtime_log!("Music range log failed: {}", error.code);
            }
            match result {
                Ok((length, bytes)) => {
                    self.length = length;
                    self.start = self.position;
                    self.buffer = bytes;
                    return Ok(());
                }
                Err(error) => last = error,
            }
        }
        Err(last)
    }
}

fn parse_range(raw: &str) -> Option<(u64, u64)> {
    let (interval, total) = raw.strip_prefix("bytes ")?.split_once('/')?;
    let (start, end) = interval.split_once('-')?;
    let (start, end, total) = (
        start.parse::<u64>().ok()?,
        end.parse::<u64>().ok()?,
        total.parse::<u64>().ok()?,
    );
    (end >= start && end < total).then_some((start, total))
}

impl Read for RangeReader {
    fn read(&mut self, out: &mut [u8]) -> io::Result<usize> {
        if out.is_empty() || self.position >= self.length {
            return Ok(0);
        }
        if self.current.load(Ordering::Acquire) != self.generation {
            return Err(io::Error::new(
                io::ErrorKind::Interrupted,
                "audio read cancelled",
            ));
        }
        if self.position < self.start || self.position >= self.start + self.buffer.len() as u64 {
            self.fetch().map_err(io::Error::other)?;
        }
        let offset = (self.position - self.start) as usize;
        let length = out.len().min(self.buffer.len() - offset);
        out[..length].copy_from_slice(&self.buffer[offset..offset + length]);
        self.position += length as u64;
        Ok(length)
    }
}

impl Seek for RangeReader {
    fn seek(&mut self, from: SeekFrom) -> io::Result<u64> {
        let position = match from {
            SeekFrom::Start(v) => i128::from(v),
            SeekFrom::Current(v) => i128::from(self.position) + i128::from(v),
            SeekFrom::End(v) => i128::from(self.length) + i128::from(v),
        };
        if position < 0 || position > i128::from(self.length) {
            return Err(io::Error::new(
                io::ErrorKind::InvalidInput,
                "invalid audio seek",
            ));
        }
        self.position = position as u64;
        Ok(self.position)
    }
}
