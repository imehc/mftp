use super::{
    delta, Event, LogEntry, LogFile, LogPage, LogReadProgress, LogService, Payload, EVENT_BYTES,
};
use crate::{
    core::diagnostics::DiagnosticOperation,
    error::{AppError, AppResult},
    models::ActivityLog,
};
use serde_json::Value;
use std::{
    collections::BTreeMap,
    fs::{self, File},
    io::{BufRead, BufReader, Read, Seek, SeekFrom},
    path::Path,
    time::{Duration, Instant, UNIX_EPOCH},
};

const READ_PROGRESS_INTERVAL: Duration = Duration::from_millis(120);

#[derive(Default, Clone)]
pub(crate) struct LogProjection {
    pub summaries: BTreeMap<String, ActivityLog>,
    pub operations: BTreeMap<String, Value>,
    pub malformed: u32,
    pub discarded: u32,
}

#[derive(Clone, PartialEq)]
struct FileFingerprint {
    id: String,
    bytes: u64,
    modified_at: u64,
}

pub(super) struct CachedProjection {
    generation: u64,
    files: Vec<FileFingerprint>,
    projection: LogProjection,
}

pub(super) fn files(root: &Path) -> AppResult<Vec<LogFile>> {
    let mut files = Vec::new();
    for entry in fs::read_dir(root)? {
        let entry = entry?;
        let name = entry.file_name().to_string_lossy().into_owned();
        if !managed(&name) || !entry.file_type()?.is_file() {
            continue;
        }
        let metadata = entry.metadata()?;
        files.push(LogFile {
            protected: name.starts_with("mftp-migrated-"),
            id: name,
            bytes: metadata.len() as f64,
            modified_at: metadata
                .modified()?
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis() as f64,
        });
    }
    files.sort_by(|left, right| left.id.cmp(&right.id));
    Ok(files)
}

fn managed(name: &str) -> bool {
    let Some(stem) = name
        .strip_prefix("mftp-")
        .and_then(|value| value.strip_suffix(".jsonl"))
    else {
        return false;
    };
    let Some((prefix, segment)) = stem.rsplit_once('-') else {
        return false;
    };
    if segment.len() != 6 || !segment.bytes().all(|byte| byte.is_ascii_digit()) || prefix.len() < 37
    {
        return false;
    }
    let split_index = prefix.len() - 36;
    if !prefix.is_char_boundary(split_index) {
        return false;
    }
    let (date, run) = prefix.split_at(split_index);
    uuid::Uuid::parse_str(run).is_ok()
        && (date == "migrated-"
            || date.len() == 11
                && date.ends_with('-')
                && date[..10]
                    .bytes()
                    .all(|byte| byte.is_ascii_digit() || byte == b'-'))
}

impl LogService {
    pub(crate) fn files(&self) -> AppResult<Vec<LogFile>> {
        self.flush_buffer()?;
        files(&self.root)
    }

    pub(crate) fn directory(&self) -> &Path {
        &self.root
    }

    pub(crate) fn usage(&self) -> AppResult<u64> {
        Ok(files(&self.root)?
            .iter()
            .map(|file| file.bytes as u64)
            .sum())
    }

    pub(crate) fn projection(&self, detail: Option<&str>) -> AppResult<LogProjection> {
        self.projection_with_progress(detail, |_| {})
    }

    pub(crate) fn projection_with_progress(
        &self,
        detail: Option<&str>,
        mut on_progress: impl FnMut(LogReadProgress),
    ) -> AppResult<LogProjection> {
        self.flush_buffer()?;
        let file_list = files(&self.root)?;
        let total_files = u32::try_from(file_list.len()).unwrap_or(u32::MAX);
        if detail.is_some() {
            let mut projection = LogProjection::default();
            for file in file_list {
                self.scan_file_range(&file.id, 0, detail, &mut projection)?;
            }
            return Ok(projection);
        }

        let generation = self.generation();
        let fingerprints: Vec<FileFingerprint> = file_list
            .iter()
            .map(|file| FileFingerprint {
                id: file.id.clone(),
                bytes: file.bytes as u64,
                modified_at: file.modified_at as u64,
            })
            .collect();

        // Check exact cache hit or incremental tail-append before scanning from scratch.
        let incremental_start: Option<(LogProjection, usize, u64)> = {
            let guard = self.cache.lock();
            if let Some(cached) = guard
                .as_ref()
                .filter(|entry| entry.generation == generation)
            {
                if cached.files == fingerprints {
                    if total_files > 0 {
                        on_progress(LogReadProgress {
                            processed_files: total_files,
                            total_files,
                        });
                    }
                    return Ok(cached.projection.clone());
                }
                if !cached.files.is_empty() && fingerprints.len() >= cached.files.len() {
                    let prefix_len = cached.files.len() - 1;
                    let prefix_matches = cached.files[..prefix_len] == fingerprints[..prefix_len];
                    let last_cached = &cached.files[prefix_len];
                    let last_current = &fingerprints[prefix_len];
                    if prefix_matches
                        && last_cached.id == last_current.id
                        && last_current.bytes >= last_cached.bytes
                    {
                        Some((cached.projection.clone(), prefix_len, last_cached.bytes))
                    } else {
                        None
                    }
                } else {
                    None
                }
            } else {
                None
            }
        };

        let (mut projection, start_index, first_offset) =
            incremental_start.unwrap_or_else(|| (LogProjection::default(), 0, 0));
        let mut last_emit: Option<Instant> = None;

        for (index, file) in file_list.iter().enumerate().skip(start_index) {
            if total_files > 0 {
                let processed_files = u32::try_from(index + 1).unwrap_or(u32::MAX);
                let should_emit = last_emit
                    .is_none_or(|instant| instant.elapsed() >= READ_PROGRESS_INTERVAL)
                    || processed_files == total_files;
                if should_emit {
                    on_progress(LogReadProgress {
                        processed_files,
                        total_files,
                    });
                    last_emit = Some(Instant::now());
                }
            }
            let offset = if index == start_index {
                first_offset
            } else {
                0
            };
            self.scan_file_range(&file.id, offset, None, &mut projection)?;
        }

        if self.generation() == generation {
            *self.cache.lock() = Some(CachedProjection {
                generation,
                files: fingerprints,
                projection: projection.clone(),
            });
        }
        Ok(projection)
    }

    fn scan_file_range(
        &self,
        file_id: &str,
        start_offset: u64,
        detail: Option<&str>,
        projection: &mut LogProjection,
    ) -> AppResult<()> {
        let mut input = File::open(self.root.join(file_id))?;
        let size = input.metadata()?.len();
        if start_offset >= size {
            return Ok(());
        }
        if start_offset > 0 {
            input.seek(SeekFrom::Start(start_offset))?;
        }
        let mut reader = BufReader::new(input.take(size - start_offset));
        let mut line = Vec::with_capacity(512);
        let mut discarded = Vec::new();
        loop {
            line.clear();
            let read = reader
                .by_ref()
                .take((EVENT_BYTES + 1) as u64)
                .read_until(b'\n', &mut line)?;
            if read == 0 {
                break;
            }
            if line.len() > EVENT_BYTES || !line.ends_with(b"\n") {
                projection.malformed = projection.malformed.saturating_add(1);
                if !line.ends_with(b"\n") {
                    loop {
                        discarded.clear();
                        let count = reader
                            .by_ref()
                            .take(8192)
                            .read_until(b'\n', &mut discarded)?;
                        if count == 0 || discarded.ends_with(b"\n") {
                            break;
                        }
                    }
                }
                continue;
            }
            // `detail` queries only rebuild one operation and do not expose malformed
            // line counts, so lines without the target id can skip full JSON parsing.
            if let Some(target) = detail {
                if !std::str::from_utf8(&line).is_ok_and(|text| text.contains(target)) {
                    continue;
                }
            }
            let event = match serde_json::from_slice::<Event>(&line) {
                Ok(event) if event.schema_version == 1 => event,
                _ => {
                    projection.malformed = projection.malformed.saturating_add(1);
                    continue;
                }
            };
            projection.apply(event, detail);
            if projection
                .summaries
                .len()
                .saturating_add(projection.operations.len())
                > 100_000
            {
                return Err(AppError::external(
                    "logs:query-capacity",
                    "Log query exceeds the metadata budget; narrow the retention range",
                ));
            }
        }
        Ok(())
    }

    #[cfg(test)]
    pub(crate) fn page(&self, after: Option<&str>, limit: u32) -> AppResult<LogPage> {
        self.page_with_progress(after, limit, |_| {})
    }

    pub(crate) fn page_with_progress(
        &self,
        after: Option<&str>,
        limit: u32,
        on_progress: impl FnMut(LogReadProgress),
    ) -> AppResult<LogPage> {
        let generation = self.generation();
        let projection = self.projection_with_progress(None, on_progress)?;
        let mut health = self.health();
        health.malformed = projection.malformed;
        health.discarded = health.discarded.max(projection.discarded);
        let mut entries = projection.entries();
        entries.sort_by(|left, right| {
            right
                .timestamp
                .total_cmp(&left.timestamp)
                .then_with(|| right.id.cmp(&left.id))
        });
        let start = if let Some(after) = after {
            let (version, id) = after
                .split_once(':')
                .ok_or_else(|| AppError::external("logs:cursor", "Invalid log cursor"))?;
            if version.parse::<u64>().ok() != Some(generation) {
                return Err(AppError::external(
                    "logs:cursor",
                    "Log files changed; restart the query",
                ));
            }
            entries
                .iter()
                .position(|entry| entry.id == id)
                .map(|index| index + 1)
                .ok_or_else(|| {
                    AppError::external("logs:cursor", "Log cursor is no longer available")
                })?
        } else {
            0
        };
        let limit = limit.clamp(1, 500) as usize;
        let end = (start + limit).min(entries.len());
        let next = (end < entries.len()).then(|| format!("{generation}:{}", entries[end - 1].id));
        Ok(LogPage {
            entries: entries.drain(start..end).collect(),
            next,
            health,
        })
    }

    pub(crate) fn detail(&self, id: &str) -> AppResult<Option<DiagnosticOperation>> {
        let mut projection = self.projection_with_progress(Some(id), |_| {})?;
        projection
            .operations
            .remove(id)
            .map(serde_json::from_value)
            .transpose()
            .map_err(AppError::from)
    }
}

impl LogProjection {
    fn apply(&mut self, event: Event, detail: Option<&str>) {
        match event.payload {
            Payload::Operation { record } => {
                if detail.is_none() {
                    self.summaries.insert(record.id.clone(), record);
                }
            }
            Payload::Protocol {
                operation_id,
                changes,
            } => {
                if detail.is_some_and(|id| id != operation_id) {
                    return;
                }
                let value = self.operations.entry(operation_id).or_insert(Value::Null);
                if !delta::apply_projection(value, &changes, detail.is_some()) {
                    self.malformed = self.malformed.saturating_add(1);
                }
            }
            Payload::Runtime {
                module,
                action,
                result,
                message,
                operation_id,
            } => {
                if detail.is_some() {
                    return;
                }
                let record = ActivityLog {
                    id: event.event_id,
                    created_at: event.timestamp,
                    source: "runtime".into(),
                    ip: module,
                    request_type: action,
                    result,
                    detail: Some(message),
                    operation_id,
                    error: None,
                };
                self.summaries.insert(record.id.clone(), record);
            }
            Payload::Gap { discarded } => {
                self.discarded = self
                    .discarded
                    .saturating_add(discarded.min(u32::MAX as u64) as u32);
            }
        }
    }

    fn entries(self) -> Vec<LogEntry> {
        let mut entries = BTreeMap::new();
        for (id, value) in self.operations {
            if let Ok(operation) = serde_json::from_value::<DiagnosticOperation>(value) {
                entries.insert(
                    id.clone(),
                    LogEntry {
                        id,
                        timestamp: operation.started_at,
                        summary: None,
                        operation: Some(operation),
                    },
                );
            }
        }
        for (_, summary) in self.summaries {
            let id = summary
                .operation_id
                .clone()
                .unwrap_or_else(|| summary.id.clone());
            let entry = entries.entry(id.clone()).or_insert_with(|| LogEntry {
                id,
                timestamp: summary.created_at as f64,
                summary: None,
                operation: None,
            });
            entry.summary = Some(summary);
        }
        entries.into_values().collect()
    }
}
