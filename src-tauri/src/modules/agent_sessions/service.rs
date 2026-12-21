use std::collections::{HashMap, VecDeque};
use std::path::{Path, PathBuf};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc,
};
use std::time::{Duration, Instant};

use parking_lot::Mutex;

use super::cache::Cache;
use super::cli::{CliCapabilities, CliProbeMode};
use super::discovery::{issue, Candidate};
use super::model::*;
use super::reader::Reader;
use super::text;
use crate::error::{AppError, AppResult, CustomErrorCode};

pub(super) const MAX_JOB_TIME: Duration = Duration::from_secs(45);

#[derive(Clone)]
pub(super) struct Entry {
    pub(super) summary: AgentSessionSummary,
    pub(super) complete: bool,
    pub(super) has_records: bool,
    pub(super) resource: Candidate,
}

#[derive(Default)]
pub(super) struct Index {
    pub(super) entries: Vec<Entry>,
    pub(super) hidden_entries: Vec<Entry>,
    pub(super) snapshot: Option<AgentSessionsSnapshot>,
    pub(super) storage: Mutex<Option<Arc<AgentSessionStorage>>>,
}

pub(crate) struct AgentSessionService {
    pub(super) home: PathBuf,
    pub(super) index: Mutex<Arc<Index>>,
    pub(super) cache: Option<Cache>,
    pub(super) cli: Mutex<Option<CliCapabilities>>,
    pub(super) cli_mode: CliProbeMode,
    pub(super) workers: usize,
    #[cfg(test)]
    pub(super) parsed: std::sync::atomic::AtomicUsize,
    pub(super) scan_gate: Mutex<()>,
    requests: Mutex<HashMap<String, Arc<AtomicBool>>>,
}

pub(super) struct RequestGuard {
    service: Arc<AgentSessionService>,
    id: String,
    pub cancel: Arc<AtomicBool>,
}

impl Drop for RequestGuard {
    fn drop(&mut self) {
        self.service.requests.lock().remove(&self.id);
    }
}

pub(super) fn error(code: CustomErrorCode) -> AppError {
    AppError::custom(code)
}

impl AgentSessionService {
    pub(crate) fn new(home: PathBuf) -> Self {
        Self {
            home,
            index: Default::default(),
            cli: Mutex::new(None),
            cli_mode: CliProbeMode::default(),
            workers: std::thread::available_parallelism().map_or(1, |n| n.get().min(4)),
            cache: None,
            #[cfg(test)]
            parsed: Default::default(),
            scan_gate: Mutex::new(()),
            requests: Mutex::new(HashMap::new()),
        }
    }

    #[cfg(test)]
    pub(super) fn with_cli_search_dirs(
        mut self,
        dirs: Vec<PathBuf>,
        action_timeout: Duration,
    ) -> Self {
        self.cli_mode = CliProbeMode::SearchDirs {
            dirs,
            action_timeout,
        };
        *self.cli.lock() = None;
        self
    }

    pub(crate) fn with_cache(mut self, root: Option<PathBuf>) -> Self {
        self.cache = root.map(Cache::new);
        self
    }

    pub(crate) fn cache_bytes(&self) -> AppResult<u64> {
        self.cache.as_ref().map_or(Ok(0), Cache::bytes)
    }

    pub(crate) fn clear_cache(&self) -> AppResult<()> {
        let _scan = self
            .scan_gate
            .try_lock()
            .ok_or_else(|| error(CustomErrorCode::AgentSessionBusy))?;
        let requests = self.requests.lock();
        if !requests.is_empty() {
            return Err(error(CustomErrorCode::AgentSessionBusy));
        }
        if let Some(cache) = &self.cache {
            cache.clear()?;
        }
        *self.index.lock() = Default::default();
        *self.cli.lock() = None;
        Ok(())
    }

    pub(super) fn begin(self: &Arc<Self>, id: String) -> AppResult<RequestGuard> {
        if id.is_empty() || id.len() > 100 {
            return Err(error(CustomErrorCode::AgentSessionInput));
        }
        let mut requests = self.requests.lock();
        if requests.len() >= 8 || requests.contains_key(&id) {
            return Err(error(CustomErrorCode::AgentSessionBusy));
        }
        let cancel = Arc::new(AtomicBool::new(false));
        requests.insert(id.clone(), cancel.clone());
        Ok(RequestGuard {
            service: self.clone(),
            id,
            cancel,
        })
    }

    pub(crate) fn cancel(&self, id: &str) {
        if let Some(cancel) = self.requests.lock().get(id) {
            cancel.store(true, Ordering::Release);
        }
    }

    pub(crate) fn shutdown(&self) {
        for cancel in self.requests.lock().values() {
            cancel.store(true, Ordering::Release);
        }
    }

    pub(crate) fn is_busy(&self) -> AppResult<bool> {
        Ok(!self.requests.lock().is_empty())
    }

    #[cfg(test)]
    pub(super) fn snapshot(
        &self,
        refresh: bool,
        cancel: &AtomicBool,
    ) -> AppResult<AgentSessionsSnapshot> {
        self.scan(refresh, cancel, |_| {})
    }

    pub(super) fn scan(
        &self,
        refresh: bool,
        cancel: &AtomicBool,
        send: impl FnMut(AgentSessionScanProgress),
    ) -> AppResult<AgentSessionsSnapshot> {
        let _scan = self
            .scan_gate
            .try_lock()
            .ok_or_else(|| error(CustomErrorCode::AgentSessionBusy))?;
        let old = self.index.lock().clone();
        if !refresh {
            if let Some(snapshot) = &old.snapshot {
                return Ok(snapshot.clone());
            }
        }
        let result = self.build_index(&old, cancel, refresh, send);
        if result.is_err() {
            *self.index.lock() = old;
        }
        result
    }

    #[cfg(test)]
    pub(super) fn query(
        &self,
        input: AgentSessionQuery,
        cancel: &AtomicBool,
    ) -> AppResult<AgentSessionPage> {
        self.query_with_progress(input, cancel, |_| {})
    }

    pub(super) fn query_with_progress(
        &self,
        input: AgentSessionQuery,
        cancel: &AtomicBool,
        mut send: impl FnMut(AgentSessionQueryProgress),
    ) -> AppResult<AgentSessionPage> {
        if input.search.chars().count() > 256
            || input.from.is_some_and(|n| !n.is_finite())
            || input.to.is_some_and(|n| !n.is_finite())
            || input.from.zip(input.to).is_some_and(|(a, b)| a > b)
            || input.min_bytes.is_some_and(|n| !n.is_finite() || n < 0.0)
        {
            return Err(error(CustomErrorCode::AgentSessionInput));
        }
        let index = self.index.lock().clone();
        let snapshot = index
            .snapshot
            .as_ref()
            .filter(|snapshot| snapshot.generation == input.generation)
            .ok_or_else(|| error(CustomErrorCode::AgentSessionChanged))?
            .clone();
        let entries = &index.entries;
        let mut complete = snapshot.complete;
        let sizes = if input.sort == SessionSort::Size || input.min_bytes.is_some() {
            let storage = self.measured(&input.generation, cancel)?;
            complete &= storage.complete;
            storage
                .items
                .iter()
                .map(|item| (item.key.clone(), item.bytes))
                .collect::<HashMap<_, _>>()
        } else {
            HashMap::new()
        };
        let needle = input.search.trim().to_lowercase();
        let started = Instant::now();
        let mut matches = Vec::new();
        let mut reader = Reader::default();
        let mut issues = Vec::new();
        let mut candidates: Vec<_> = entries
            .iter()
            .filter(|entry| {
                let summary = &entry.summary;
                !(input.agent.is_some_and(|agent| agent != summary.agent)
                    || input
                        .archived
                        .is_some_and(|archived| archived != summary.archived)
                    || input.from.is_some_and(|from| summary.updated_at < from)
                    || input.to.is_some_and(|to| summary.updated_at > to)
                    || input.min_bytes.is_some_and(|minimum| {
                        sizes
                            .get(&summary.key)
                            .copied()
                            .flatten()
                            .is_none_or(|bytes| bytes < minimum)
                    }))
            })
            .collect();
        if input.sort == SessionSort::Size {
            candidates.sort_by(|a, b| {
                let (a, b) = (&a.summary, &b.summary);
                let a_size = sizes.get(&a.key).copied().flatten();
                let b_size = sizes.get(&b.key).copied().flatten();
                match (a_size, b_size) {
                    (Some(a), Some(b)) => b.total_cmp(&a),
                    (Some(_), None) => std::cmp::Ordering::Less,
                    (None, Some(_)) => std::cmp::Ordering::Greater,
                    (None, None) => std::cmp::Ordering::Equal,
                }
                .then(b.updated_at.total_cmp(&a.updated_at))
                .then(a.key.cmp(&b.key))
            });
        }

        let limit = input.limit.clamp(1, 200) as usize;
        let mut cursor = input.offset as usize;
        let count = candidates.len();
        let mut last_progress: Option<Instant> = None;
        for entry in candidates.into_iter().skip(cursor) {
            if cancel.load(Ordering::Acquire) {
                return Err(error(CustomErrorCode::AgentSessionCancelled));
            }
            if started.elapsed() > MAX_JOB_TIME {
                complete = false;
                issue(
                    &mut issues,
                    entry.summary.agent,
                    &entry.resource.path,
                    error(CustomErrorCode::AgentSessionLimit),
                );
                break;
            }
            cursor += 1;
            let mut summary = entry.summary.clone();
            if !needle.is_empty() {
                if last_progress
                    .is_none_or(|instant| instant.elapsed() >= Duration::from_millis(120))
                {
                    send(AgentSessionQueryProgress {
                        scanned: u32::try_from(cursor).unwrap_or(u32::MAX),
                        total: u32::try_from(count).unwrap_or(u32::MAX),
                    });
                    last_progress = Some(Instant::now());
                }
                let metadata = format!(
                    "{} {} {}",
                    summary.title,
                    summary.cwd,
                    summary.session_id.as_deref().unwrap_or_default()
                )
                .to_lowercase();
                let path = Path::new(&summary.path);
                let mut found = None;
                let mut tail = String::new();
                let read =
                    reader.visit(&entry.resource, &summary.revision, cancel, |message, _| {
                        if found.is_none() {
                            let combined = if message.continuation {
                                format!("{}{}", tail, message.text)
                            } else {
                                message.text.clone()
                            };
                            if combined.to_lowercase().contains(&needle) {
                                found = Some((message.index, text::excerpt(&combined, &needle)));
                            }
                            tail = message
                                .text
                                .chars()
                                .rev()
                                .take(256)
                                .collect::<Vec<_>>()
                                .into_iter()
                                .rev()
                                .collect();
                        }
                        Ok(())
                    });
                match read {
                    Ok(transcript) => {
                        if !transcript.complete {
                            complete = false;
                            issue(
                                &mut issues,
                                summary.agent,
                                path,
                                error(CustomErrorCode::AgentSessionPartial),
                            );
                        }
                        if let Some((index, preview)) = found {
                            summary.match_index = Some(index);
                            summary.preview = preview;
                        } else if !metadata.contains(&needle) {
                            continue;
                        }
                    }
                    Err(err) if err.code == CustomErrorCode::AgentSessionCancelled.as_str() => {
                        return Err(err)
                    }
                    Err(err) => {
                        complete = false;
                        issue(&mut issues, summary.agent, path, err);
                        if !metadata.contains(&needle) {
                            continue;
                        }
                    }
                }
            }
            matches.push(summary);
            if matches.len() == limit {
                break;
            }
        }
        self.check_generation(&input.generation)?;
        // A text page only knows how many matches it returned. The cursor
        // counts examined candidates, including misses, in this sorted view.
        let total = if needle.is_empty() {
            count as u32
        } else {
            matches.len() as u32
        };
        let next_offset = (cursor < count && matches.len() == limit).then_some(cursor as u32);
        Ok(AgentSessionPage {
            generation: input.generation,
            items: matches,
            total,
            next_offset,
            complete,
            issues,
        })
    }

    pub(super) fn check_generation(&self, generation: &str) -> AppResult<()> {
        if self
            .index
            .lock()
            .snapshot
            .as_ref()
            .is_some_and(|snapshot| snapshot.generation == generation)
        {
            Ok(())
        } else {
            Err(error(CustomErrorCode::AgentSessionChanged))
        }
    }

    #[allow(clippy::too_many_arguments)]
    pub(super) fn detail_page(
        &self,
        generation: &str,
        key: &str,
        offset: Option<u32>,
        limit: u32,
        only_chat: bool,
        match_index: Option<u32>,
        cancel: &AtomicBool,
    ) -> AppResult<AgentSessionDetail> {
        self.check_generation(generation)?;
        let summary = self
            .index
            .lock()
            .entries
            .iter()
            .find(|entry| entry.summary.key == key)
            .cloned()
            .ok_or_else(|| error(CustomErrorCode::AgentSessionMissing))?;
        let resource = summary.resource;
        let summary = summary.summary;
        let limit = limit.clamp(1, 100) as usize;
        let mut reader = Reader::default();
        let mut included = 0u32;
        let mut page_start = offset.unwrap_or(0);
        // With no explicit offset, anchor the page on the search match in the
        // filtered stream so sparse chat views never page through hidden
        // tool or reasoning segments.
        let mut anchored = offset.is_some() || match_index.is_none();
        let mut messages = Vec::new();
        let mut first_page = Vec::new();
        let mut pending = VecDeque::new();
        let transcript = reader.visit(&resource, &summary.revision, cancel, |message, _| {
            if only_chat
                && !matches!(message.role, SessionRole::User | SessionRole::Assistant)
                && Some(message.index) != match_index
            {
                return Ok(());
            }
            let position = included;
            included = included.saturating_add(1);
            if anchored {
                if position >= page_start && messages.len() < limit {
                    messages.push(message);
                }
                return Ok(());
            }
            let is_match = Some(message.index) == match_index;
            if position < limit as u32 {
                first_page.push(message.clone());
            }
            pending.push_back(message);
            if pending.len() > limit {
                pending.pop_front();
            }
            if is_match {
                page_start = position - (position % limit as u32);
                let ring_start = position + 1 - pending.len() as u32;
                let skip = (page_start - ring_start) as usize;
                messages.extend(pending.drain(skip..));
                pending.clear();
                anchored = true;
            }
            Ok(())
        })?;
        if !anchored {
            messages = first_page;
            page_start = 0;
        }
        self.check_generation(generation)?;
        let total = included;
        let end = page_start.saturating_add(messages.len() as u32);
        Ok(AgentSessionDetail {
            session: summary,
            messages,
            offset: page_start,
            total,
            unfiltered_total: transcript.total,
            next_offset: (end < total).then_some(end),
            complete: transcript.complete,
        })
    }

    #[cfg(test)]
    pub(super) fn detail(
        &self,
        generation: &str,
        key: &str,
        offset: u32,
        limit: u32,
        cancel: &AtomicBool,
    ) -> AppResult<AgentSessionDetail> {
        self.detail_page(generation, key, Some(offset), limit, false, None, cancel)
    }
    pub(super) fn image(
        &self,
        generation: &str,
        key: &str,
        message_index: u32,
        image_index: u32,
        cancel: &AtomicBool,
    ) -> AppResult<AgentSessionImagePayload> {
        self.check_generation(generation)?;
        let summary = self
            .index
            .lock()
            .entries
            .iter()
            .find(|entry| entry.summary.key == key)
            .cloned()
            .ok_or_else(|| error(CustomErrorCode::AgentSessionMissing))?;
        let resource = summary.resource;
        let summary = summary.summary;
        let mut reader = Reader::default();
        let mut result = None;
        reader.visit(&resource, &summary.revision, cancel, |message, images| {
            if message.index == message_index {
                result = images
                    .get(image_index as usize)
                    .map(|image| image.read(&self.home));
            }
            Ok(())
        })?;
        self.check_generation(generation)?;
        result.ok_or_else(|| error(CustomErrorCode::AgentSessionImage))?
    }
}
