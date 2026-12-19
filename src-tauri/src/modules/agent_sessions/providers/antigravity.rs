//! Antigravity CLI: optional shared catalog and one trajectory per conversation.
use std::collections::HashMap;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};

use rusqlite::{Connection, OptionalExtension, Row};

use super::discovery::Candidate;
use super::images::NativeImage;
use super::model::{AgentSessionMessage, SessionContentAvailability};
use super::protobuf::{Message, MAX_BYTES};
use super::sqlite_snapshot::{self, Snapshot};
use super::transcript::Transcript;
use super::{antigravity_steps as steps, input, revision, text};
use crate::error::{AppError, AppResult, CustomErrorCode};

#[derive(Default)]
struct Summary {
    title: String,
    preview: String,
    cwd: String,
    updated: Option<f64>,
    archived: bool,
    child: bool,
    present: bool,
}

pub(super) struct Catalog {
    pub database: PathBuf,
    revision: String,
    summaries: HashMap<String, Summary>,
}

fn invalid() -> AppError {
    AppError::custom(CustomErrorCode::AgentSessionFormat)
}

fn check(cancel: &AtomicBool, count: usize) -> AppResult<()> {
    if cancel.load(Ordering::Acquire) {
        Err(AppError::custom(CustomErrorCode::AgentSessionCancelled))
    } else if count > 100_000 {
        Err(AppError::custom(CustomErrorCode::AgentSessionLimit))
    } else {
        Ok(())
    }
}

fn file_path(uri: &str) -> String {
    url::Url::parse(uri)
        .ok()
        .and_then(|url| url.to_file_path().ok())
        .map(|p| p.to_string_lossy().into_owned())
        .unwrap_or_else(|| uri.to_owned())
}

fn exists(db: &Connection, table: &str) -> AppResult<bool> {
    Ok(db.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name=?1)",
        [table],
        |row| row.get(0),
    )?)
}

fn column<'a>(row: &'a Row<'_>, field: &str) -> AppResult<&'a str> {
    let value = match row.get_ref(field) {
        Err(rusqlite::Error::InvalidColumnName(_)) => return Ok(""),
        result => result?,
    };
    Ok(value
        .as_str_or_null()
        .map_err(|_| invalid())?
        .unwrap_or_default())
}

fn number(row: &Row<'_>, field: &str) -> AppResult<i64> {
    match row.get_ref(field) {
        Err(rusqlite::Error::InvalidColumnName(_)) | Ok(rusqlite::types::ValueRef::Null) => Ok(0),
        Ok(rusqlite::types::ValueRef::Integer(n)) => Ok(n),
        Ok(rusqlite::types::ValueRef::Text(bytes)) => {
            Ok(i64::from(matches!(bytes, b"1" | b"true")))
        }
        _ => Err(invalid()),
    }
}

impl Catalog {
    pub fn load(root: &Path, cancel: &AtomicBool) -> AppResult<Option<Self>> {
        let database = root.with_file_name("conversation_summaries.db");
        if !database.try_exists()? {
            return Ok(None);
        }
        let snapshot = Snapshot::open(&database, cancel)?;
        let db = snapshot.connection();
        let mut summaries = HashMap::<String, Summary>::new();
        sqlite_snapshot::run(db, cancel, || {
            let mut count = 0;
            for (table, sql) in [
                (
                    "conversation_summaries",
                    "SELECT * FROM conversation_summaries",
                ),
                (
                    "conversations_fts",
                    "SELECT * FROM conversations_fts WHERE chunk_index=-1",
                ),
                ("conversation_parents", "SELECT * FROM conversation_parents"),
            ] {
                if !exists(db, table)? {
                    continue;
                }
                let mut statement = db.prepare(sql)?;
                let mut rows = statement.query([])?;
                while let Some(row) = rows.next()? {
                    count += 1;
                    check(cancel, count)?;
                    let id = column(row, "conversation_id")?;
                    if id.is_empty() || id.len() > 512 || summaries.len() > 20_000 {
                        return Err(AppError::custom(CustomErrorCode::AgentSessionLimit));
                    }
                    let item = summaries.entry(id.to_owned()).or_default();
                    if table == "conversation_parents" {
                        item.child |= !column(row, "parent_id")?.is_empty();
                        continue;
                    }
                    item.present = true;
                    item.child |= !column(row, "parent_conversation_id")?.is_empty()
                        || number(row, "nesting_depth")? > 0;
                    item.archived |= number(row, "archived")? != 0;
                    if item.title.is_empty() {
                        item.title = text::safe_preview(column(row, "title")?);
                    }
                    if item.preview.is_empty() {
                        item.preview = text::safe_preview(column(row, "preview")?);
                    }
                    if item.cwd.is_empty() {
                        let uris = column(row, "workspace_uris")?;
                        let parsed = serde_json::from_str::<Vec<String>>(uris).ok();
                        let uri = parsed
                            .as_ref()
                            .and_then(|v| v.first())
                            .map(String::as_str)
                            .unwrap_or_else(|| if uris.is_empty() { "" } else { uris });
                        item.cwd = text::safe_preview(&file_path(if uri.is_empty() {
                            column(row, "workspace")?
                        } else {
                            uri
                        }));
                    }
                    if item.updated.is_none() {
                        item.updated = match row.get_ref("last_modified_time") {
                            Ok(rusqlite::types::ValueRef::Integer(n)) => text::timestamp(&n.into()),
                            Ok(rusqlite::types::ValueRef::Text(bytes)) => {
                                std::str::from_utf8(bytes).ok().and_then(|s| {
                                    chrono::DateTime::parse_from_rfc3339(s)
                                        .or_else(|_| {
                                            chrono::DateTime::parse_from_str(
                                                s,
                                                "%Y-%m-%d %H:%M:%S%.f%:z",
                                            )
                                        })
                                        .ok()
                                        .map(|d| d.timestamp_millis() as f64)
                                })
                            }
                            _ => None,
                        };
                    }
                }
            }
            Ok(())
        })?;
        Ok(Some(Self {
            database,
            revision: snapshot.revision().into(),
            summaries,
        }))
    }
}

pub(super) fn is_pb(path: &Path) -> bool {
    path.extension().is_some_and(|ext| ext == "pb")
}

pub(super) fn fingerprint(resource: &Candidate) -> AppResult<(String, f64)> {
    let (mut version, updated) = if is_pb(&resource.path) {
        revision::fingerprint(&resource.path)?
    } else {
        sqlite_snapshot::fingerprint(&resource.path)?
    };
    if let Some(catalog) = &resource.antigravity {
        if sqlite_snapshot::fingerprint(&catalog.database)?.0 != catalog.revision {
            return Err(AppError::custom(CustomErrorCode::AgentSessionChanged));
        }
        version.push('/');
        version.push_str(&catalog.revision);
    }
    Ok((version, updated))
}

fn summary<'a>(resource: &'a Candidate, id: &str) -> Option<&'a Summary> {
    let map = &resource.antigravity.as_ref()?.summaries;
    map.get(id)
        .or_else(|| map.get(resource.path.file_stem()?.to_str()?))
}

fn start(resource: &Candidate, id: String, meta: &Message<'_>) -> AppResult<Option<Transcript>> {
    let summary = summary(resource, &id);
    if meta.text(5).is_some()
        || meta.int(17).is_some_and(|n| n > 0)
        || summary.is_some_and(|item| item.child)
    {
        return Ok(None);
    }
    let workspace = meta.child(1)?;
    let mut out = Transcript {
        id: Some(id),
        created: steps::timestamp(&meta.child(2)?),
        cwd: workspace
            .text(1)
            .or_else(|| workspace.text(2))
            .or_else(|| meta.text(7))
            .map(file_path)
            .unwrap_or_default(),
        ..Default::default()
    };
    if let Some(s) = summary {
        out.title.clone_from(&s.title);
        out.archived = s.archived;
        out.updated = s.updated;
        if out.cwd.is_empty() {
            out.cwd.clone_from(&s.cwd);
        }
    }
    Ok(Some(out))
}

fn generator(data: &Message<'_>) -> AppResult<Option<String>> {
    let chat = data.child(1)?;
    Ok(chat
        .text(19)
        .or_else(|| chat.text(21))
        .or_else(|| chat.text(22))
        .map(str::to_owned))
}

fn blob<'a>(row: &'a Row<'_>, index: usize) -> AppResult<&'a [u8]> {
    Ok(row
        .get_ref(index)?
        .as_blob_or_null()
        .map_err(|_| invalid())?
        .unwrap_or_default())
}

fn database(
    resource: &Candidate,
    version: &str,
    cancel: &AtomicBool,
    mut callback: impl FnMut(AgentSessionMessage, &[NativeImage<'_>]) -> AppResult<()>,
) -> AppResult<Transcript> {
    // Do not retain a snapshot per file for the entire scan.
    let snapshot = Snapshot::open(&resource.path, cancel)?;
    if version.split('/').next() != Some(snapshot.revision()) {
        return Err(AppError::custom(CustomErrorCode::AgentSessionChanged));
    }
    let db = snapshot.connection();
    sqlite_snapshot::run(db, cancel, || {
        let (id, cascade): (String, Option<String>) = db.query_row(
            "SELECT trajectory_id,cascade_id FROM trajectory_meta LIMIT 1",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )?;
        let id = cascade.filter(|s| !s.is_empty()).unwrap_or(id);
        let data = if exists(db, "trajectory_metadata_blob")? {
            db.query_row(
                "SELECT data FROM trajectory_metadata_blob WHERE id='main'",
                [],
                |row| row.get::<_, Option<Vec<u8>>>(0),
            )
            .optional()?
            .flatten()
            .unwrap_or_default()
        } else {
            Vec::new()
        };
        let Some(mut out) = start(resource, id, &Message::parse(&data, cancel)?)? else {
            return Ok(Transcript::default());
        };
        if exists(db, "gen_metadata")? {
            let mut statement =
                db.prepare("SELECT data FROM gen_metadata ORDER BY idx DESC LIMIT 32")?;
            let mut rows = statement.query([])?;
            while let Some(row) = rows.next()? {
                out.model = generator(&Message::parse(blob(row, 0)?, cancel)?)?;
                if out.model.is_some() {
                    break;
                }
            }
        }
        let mut statement =
            db.prepare("SELECT step_payload,metadata,error_details FROM steps ORDER BY idx")?;
        let mut rows = statement.query([])?;
        let mut count = 0;
        while let Some(row) = rows.next()? {
            count += 1;
            check(cancel, count)?;
            let payload = Message::parse(blob(row, 0)?, cancel)?;
            let metadata = blob(row, 1)?;
            let error = blob(row, 2)?;
            let meta = if metadata.is_empty() {
                payload.child(5)?
            } else {
                Message::parse(metadata, cancel)?
            };
            let err = if error.is_empty() {
                payload.child(31)?
            } else {
                Message::parse(error, cancel)?
            };
            steps::visit(&mut out, &payload, &meta, &err, cancel, &mut callback)?;
        }
        Ok(out)
    })
}

fn protobuf(
    resource: &Candidate,
    version: &str,
    cancel: &AtomicBool,
    mut callback: impl FnMut(AgentSessionMessage, &[NativeImage<'_>]) -> AppResult<()>,
) -> AppResult<Transcript> {
    let length = revision::revision_length(version)?;
    if length > MAX_BYTES as u64 {
        return Err(AppError::custom(CustomErrorCode::AgentSessionLimit));
    }
    let mut bytes = Vec::new();
    input::open(&resource.path, Some(length), cancel)?.read_to_end(&mut bytes)?;
    let parsed = Message::parse(&bytes, cancel).and_then(|trajectory| {
        let id = trajectory
            .text(6)
            .or_else(|| trajectory.text(1))
            .filter(|s| s.len() <= 512 && !s.contains(char::is_control))
            .ok_or_else(invalid)?;
        Ok((trajectory, id))
    });
    let (trajectory, id) = match parsed {
        Ok(pair) => pair,
        Err(err) if err.code == CustomErrorCode::AgentSessionFormat.as_str() => {
            let id = resource
                .path
                .file_stem()
                .and_then(|s| s.to_str())
                .ok_or_else(invalid)?;
            let Some(s) = summary(resource, id) else {
                return Err(err);
            };
            if s.child {
                return Ok(Transcript::default());
            }
            if !s.present {
                return Err(err);
            }
            return Ok(Transcript {
                id: Some(id.into()),
                title: s.title.clone(),
                preview: s.preview.clone(),
                cwd: s.cwd.clone(),
                updated: s.updated,
                archived: s.archived,
                content_availability: SessionContentAvailability::Encrypted,
                ..Default::default()
            });
        }
        Err(err) => return Err(err),
    };
    let Some(mut out) = start(resource, id.to_owned(), &trajectory.child(7)?)? else {
        return Ok(Transcript::default());
    };
    for gen in trajectory.children(3) {
        if let Some(name) = generator(&gen?)? {
            out.model = Some(name);
        }
    }
    for (index, step) in trajectory.children(2).enumerate() {
        check(cancel, index + 1)?;
        let step = step?;
        steps::visit(
            &mut out,
            &step,
            &step.child(5)?,
            &step.child(31)?,
            cancel,
            &mut callback,
        )?;
    }
    Ok(out)
}

pub(super) fn visit(
    resource: &Candidate,
    version: &str,
    cancel: &AtomicBool,
    callback: impl FnMut(AgentSessionMessage, &[NativeImage<'_>]) -> AppResult<()>,
) -> AppResult<Transcript> {
    check(cancel, 0)?;
    let mut out = if is_pb(&resource.path) {
        protobuf(resource, version, cancel, callback)?
    } else {
        database(resource, version, cancel, callback)?
    };
    if out.title.is_empty() {
        out.title.clone_from(&out.preview);
    }
    Ok(out)
}
