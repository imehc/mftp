use std::collections::HashMap;
use std::path::Path;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc,
};
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use super::cache::ScanCache;
use super::cli::{self, CliCapabilities};
use super::discovery::{self, issue, Candidate};
use super::model::*;
use super::reader::{self, Reader};
use super::service::{error, AgentSessionService, Entry, Index, MAX_JOB_TIME};
use super::text;
use crate::error::{AppResult, CustomErrorCode};

fn parse(
    resource: &Candidate,
    revision: String,
    updated: f64,
    reader: &mut Reader,
    cancel: &AtomicBool,
) -> AppResult<Entry> {
    let key = resource.key();
    let transcript = reader.visit(resource, &revision, cancel, |_, _| Ok(()))?;
    let entry = Entry {
        complete: transcript.complete,
        has_records: transcript.count > 0
            || transcript.total > 0
            || transcript.content_availability == SessionContentAvailability::Encrypted,
        resource: resource.clone(),
        summary: AgentSessionSummary {
            key,
            agent: resource.agent,
            session_id: transcript.id,
            title: transcript.title,
            preview: transcript.preview,
            cwd: text::safe_preview(&transcript.cwd),
            path: resource.path.to_string_lossy().into_owned(),
            updated_at: if matches!(
                resource.agent,
                SessionAgent::Opencode
                    | SessionAgent::Qoder
                    | SessionAgent::Codebuddy
                    | SessionAgent::Copilot
                    | SessionAgent::Gemini
                    | SessionAgent::Antigravity
            ) {
                transcript.updated.unwrap_or(updated)
            } else {
                updated
            },
            created_at: transcript.created,
            message_count: transcript.count,
            revision,
            match_index: None,
            model: transcript.model,
            archived: resource.archived || transcript.archived,
            content_availability: transcript.content_availability,
            actions: AgentSessionActions::default(),
        },
    };

    Ok(entry)
}

struct Job {
    resource: Candidate,
    revision: String,
    updated: f64,
}

fn parse_batch(
    jobs: &[Job],
    reader: &mut Reader,
    cancel: &AtomicBool,
    workers: usize,
    started: Instant,
) -> Vec<AppResult<Entry>> {
    // Only independent, file-backed readers may be distributed. The owner
    // keeps the shared SQLite snapshots captured during discovery.
    let run = |job: &Job, r: &mut Reader| {
        if cancel.load(Ordering::Acquire) {
            return Err(error(CustomErrorCode::AgentSessionCancelled));
        }
        if started.elapsed() > MAX_JOB_TIME {
            return Err(error(CustomErrorCode::AgentSessionLimit));
        }
        parse(&job.resource, job.revision.clone(), job.updated, r, cancel)
    };
    let count = workers.min(jobs.len());
    if count <= 1
        || jobs.iter().any(|j| {
            matches!(
                j.resource.agent,
                SessionAgent::Opencode | SessionAgent::Qoder
            )
        })
    {
        return jobs.iter().map(|job| run(job, reader)).collect();
    }
    std::thread::scope(|scope| {
        let mut handles = vec![];
        let mut output = Vec::with_capacity(jobs.len());
        let mut chunks = jobs.chunks(jobs.len().div_ceil(count));
        let first = chunks.next().unwrap_or_default();
        for chunk in chunks {
            let worker = std::thread::Builder::new().spawn_scoped(scope, move || {
                let mut r = Reader::default();
                chunk.iter().map(|job| run(job, &mut r)).collect::<Vec<_>>()
            });
            handles.push((chunk, worker));
        }
        output.extend(first.iter().map(|job| run(job, reader)));
        for (chunk, worker) in handles {
            match worker {
                Ok(handle) => match handle.join() {
                    Ok(results) => output.extend(results),
                    Err(_) => output.extend(
                        chunk
                            .iter()
                            .map(|_| Err(error(CustomErrorCode::AgentSessionRead))),
                    ),
                },
                Err(_) => output.extend(chunk.iter().map(|job| run(job, reader))),
            }
        }
        output
    })
}

#[derive(Default)]
struct Build {
    entries: Vec<Entry>,
    hidden_entries: Vec<Entry>,
    sources: Vec<SessionSource>,
    issues: Vec<SessionIssue>,
}

impl Build {
    fn push(&mut self, mut entry: Entry, home: &Path, cli: &CliCapabilities) {
        entry.summary.actions = cli::session_actions(home, &entry.resource, &entry.summary, cli);
        if !entry.complete {
            issue(
                &mut self.issues,
                entry.resource.agent,
                &entry.resource.path,
                error(CustomErrorCode::AgentSessionPartial),
            );
        }
        if entry.has_records {
            if let Some(source) = self
                .sources
                .iter_mut()
                .find(|s| s.agent == entry.resource.agent)
            {
                source.count += 1;
            }
            self.entries.push(entry);
        } else {
            self.hidden_entries.push(entry);
        }
    }

    fn snapshot(&mut self, final_batch: bool) -> AgentSessionsSnapshot {
        self.entries.sort_by(|a, b| {
            b.summary
                .updated_at
                .total_cmp(&a.summary.updated_at)
                .then(a.summary.key.cmp(&b.summary.key))
        });
        AgentSessionsSnapshot {
            generation: uuid::Uuid::new_v4().to_string(),
            scanned_at: SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_secs_f64()
                * 1000.0,
            sources: self.sources.clone(),
            total: self.entries.len() as u32,
            issues: self.issues.clone(),
            complete: final_batch && self.issues.is_empty(),
        }
    }
}

impl AgentSessionService {
    pub(super) fn build_index(
        &self,
        previous: &Index,
        cancel: &AtomicBool,
        refresh_cli: bool,
        mut send: impl FnMut(AgentSessionScanProgress),
    ) -> AppResult<AgentSessionsSnapshot> {
        let started = Instant::now();
        let cli = self.cli_capabilities(refresh_cli);
        let old: HashMap<_, _> = previous
            .entries
            .iter()
            .chain(&previous.hidden_entries)
            .filter(|e| e.complete)
            .map(|e| (e.summary.key.as_str(), e))
            .collect();
        let mut reader = Reader::default();
        let mut scan = super::scan::Scan::new(&mut send);
        let mut cache = ScanCache::start(self.cache.as_ref());
        let found = discovery::discover(&self.home, &mut reader, &mut cache, cancel, &mut scan)?;
        let mut build = Build {
            sources: found.sources,
            issues: found.issues,
            ..Default::default()
        };
        let total = found.candidates.len() as u32;
        let mut candidates = super::scan::index_order(found.candidates).peekable();
        let mut processed = 0;
        let mut published = previous.snapshot.is_some();
        while let Some(first) = candidates.peek() {
            if cancel.load(Ordering::Acquire) {
                return Err(error(CustomErrorCode::AgentSessionCancelled));
            }
            if started.elapsed() > MAX_JOB_TIME {
                issue(
                    &mut build.issues,
                    first.agent,
                    &first.path,
                    error(CustomErrorCode::AgentSessionLimit),
                );
                break;
            }
            let mut agent = first.agent;
            let mut jobs = Vec::new();
            let batch = if published { 32 } else { 12 };
            for resource in candidates.by_ref().take(batch) {
                if cancel.load(Ordering::Acquire) {
                    return Err(error(CustomErrorCode::AgentSessionCancelled));
                }
                agent = resource.agent;
                scan.report(agent, processed, Some(total));
                processed += 1;
                let (revision, updated) = match reader::fingerprint(&resource, cancel) {
                    Ok(pair) => pair,
                    Err(err) => {
                        issue(&mut build.issues, agent, &resource.path, err);
                        continue;
                    }
                };
                let key = resource.key();
                if let Some(entry) = old
                    .get(key.as_str())
                    .filter(|e| e.summary.revision == revision)
                {
                    cache.retain(&key);
                    build.push(
                        Entry {
                            resource,
                            summary: entry.summary.clone(),
                            has_records: entry.has_records,
                            complete: true,
                        },
                        &self.home,
                        &cli,
                    );
                } else if let Some((summary, has_records)) = cache.summary(&key, &revision) {
                    build.push(
                        Entry {
                            resource,
                            summary,
                            has_records,
                            complete: true,
                        },
                        &self.home,
                        &cli,
                    );
                } else {
                    jobs.push(Job {
                        resource,
                        revision,
                        updated,
                    });
                }
            }
            #[cfg(test)]
            self.parsed.fetch_add(jobs.len(), Ordering::Relaxed);
            let results = parse_batch(&jobs, &mut reader, cancel, self.workers, started);
            for (job, result) in jobs.into_iter().zip(results) {
                match result {
                    Ok(entry) => {
                        if entry.complete {
                            cache.save_summary(&entry.summary, entry.has_records);
                        }
                        build.push(entry, &self.home, &cli);
                    }
                    Err(err) if err.code == CustomErrorCode::AgentSessionCancelled.as_str() => {
                        return Err(err)
                    }
                    Err(err) => issue(
                        &mut build.issues,
                        job.resource.agent,
                        &job.resource.path,
                        err,
                    ),
                }
            }
            if cancel.load(Ordering::Acquire) {
                return Err(error(CustomErrorCode::AgentSessionCancelled));
            }
            if processed == total {
                scan.report(agent, total, Some(total));
            } else if !published && !build.entries.is_empty() {
                let preview = build.snapshot(false);
                *self.index.lock() = Arc::new(Index {
                    entries: build.entries.clone(),
                    hidden_entries: build.hidden_entries.clone(),
                    snapshot: Some(preview.clone()),
                    ..Default::default()
                });
                scan.preview(preview, agent, processed, total);
                published = true;
            }
        }
        let snapshot = build.snapshot(true);
        let _ = cache.finish(snapshot.complete, cancel);
        if cancel.load(Ordering::Acquire) {
            return Err(error(CustomErrorCode::AgentSessionCancelled));
        }
        *self.index.lock() = Arc::new(Index {
            entries: build.entries,
            hidden_entries: build.hidden_entries,
            snapshot: Some(snapshot.clone()),
            ..Default::default()
        });
        Ok(snapshot)
    }
}
