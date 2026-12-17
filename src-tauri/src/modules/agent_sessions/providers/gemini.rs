//! Gemini CLI stores full snapshots and edits in a single append-only log.
use std::collections::{HashMap, HashSet};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use serde_json::Value;

use super::images::{self, NativeImage};
use super::model::{AgentSessionMessage, SessionRole};
use super::transcript::{emit, message, Transcript};
use super::{input, json, revision, text};
use crate::error::{AppError, AppResult, CustomErrorCode};

fn invalid() -> AppError {
    AppError::custom(CustomErrorCode::AgentSessionFormat)
}

fn limit() -> AppError {
    AppError::custom(CustomErrorCode::AgentSessionLimit)
}

fn check(cancel: &AtomicBool, start: Instant) -> AppResult<()> {
    if cancel.load(Ordering::Acquire) {
        Err(AppError::custom(CustomErrorCode::AgentSessionCancelled))
    } else if start.elapsed() > Duration::from_secs(45) {
        Err(limit())
    } else {
        Ok(())
    }
}

fn sidecars(path: &Path) -> AppResult<[PathBuf; 2]> {
    let project = path.ancestors().nth(2).ok_or_else(invalid)?;
    let root = project.ancestors().nth(2).ok_or_else(invalid)?;
    Ok([project.join(".project_root"), root.join("projects.json")])
}

fn regular(path: &Path) -> AppResult<bool> {
    match path.symlink_metadata() {
        Ok(meta) => Ok(meta.is_file() && path.canonicalize()? == path),
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(err) => Err(err.into()),
    }
}

pub(super) fn fingerprint(path: &Path) -> AppResult<(String, f64)> {
    let (mut revision, updated) = revision::fingerprint(path)?;
    for meta in sidecars(path)? {
        revision.push('/');
        if regular(&meta)? {
            revision.push_str(&revision::fingerprint(&meta)?.0);
        }
    }
    Ok((revision, updated))
}

fn cwd(path: &Path, header: &Value, cancel: &AtomicBool) -> AppResult<String> {
    let [marker, projects] = sidecars(path)?;
    if regular(&marker)? && marker.metadata()?.len() <= 16_384 {
        let mut value = String::new();
        input::open(&marker, None, cancel)?
            .take(16_385)
            .read_to_string(&mut value)?;
        if !value.trim().is_empty() {
            return Ok(value.trim().into());
        }
    }
    if regular(&projects)? && projects.metadata()?.len() <= 4 * 1024 * 1024 {
        let mut bytes = Vec::new();
        input::open(&projects, None, cancel)?
            .take(4 * 1024 * 1024)
            .read_to_end(&mut bytes)?;
        let name = marker
            .parent()
            .and_then(Path::file_name)
            .and_then(|s| s.to_str());
        if let Ok(value) = json::parse(&bytes, cancel) {
            if let Some((path, _)) = value["projects"].as_object().and_then(|map| {
                map.iter()
                    .find(|(_, id)| name.is_some() && id.as_str() == name)
            }) {
                return Ok(path.to_owned());
            }
        }
    }
    Ok(header["directories"][0].as_str().unwrap_or_default().into())
}

#[derive(Default)]
struct Log {
    header: Value,
    order: Vec<String>,
    messages: HashMap<String, Value>,
}

impl Log {
    fn upsert(&mut self, msg: Value) -> AppResult<()> {
        let id = msg["id"].as_str().ok_or_else(invalid)?.to_owned();
        if !self.messages.contains_key(&id) {
            self.order.push(id.clone());
        }
        self.messages.insert(id, msg);
        Ok(())
    }

    fn edit(&mut self, patch: &mut Value) {
        let Some(msg) = patch["id"]
            .as_str()
            .and_then(|id| self.messages.get_mut(id))
        else {
            return;
        };
        if let Some(content) = patch.get_mut("content") {
            msg["content"] = content.take();
        }
        if let (Some(calls), Some(updates)) = (
            msg.get_mut("toolCalls").and_then(Value::as_array_mut),
            patch.get_mut("toolCalls").and_then(Value::as_array_mut),
        ) {
            let mut by_id: HashMap<_, _> = calls
                .iter_mut()
                .filter_map(|call| Some((call["id"].as_str()?.to_owned(), call)))
                .collect();
            for change in updates {
                if let Some(call) = change["id"].as_str().and_then(|id| by_id.get_mut(id)) {
                    if let Some(result) = change.get_mut("result") {
                        call["result"] = result.take();
                    }
                }
            }
        }
    }

    fn apply(&mut self, mut record: Value) -> AppResult<()> {
        if let Some(target) = record["$rewindTo"].as_str() {
            let index = self
                .order
                .iter()
                .position(|id| id == target)
                .unwrap_or_default();
            for id in self.order.drain(index..) {
                self.messages.remove(&id);
            }
        } else if let Some(patch) = record.get_mut("$patch") {
            self.edit(patch);
            if let Some(updates) = patch.get_mut("updates").and_then(Value::as_array_mut) {
                for update in updates {
                    self.edit(update);
                }
            }
            for id in array(&patch["removeIds"]).iter().filter_map(Value::as_str) {
                self.messages.remove(id);
            }
            // orderIds covers the edited window only. Keep the unmentioned prefix.
            if patch.get("removeIds").is_some() || patch.get("orderIds").is_some() {
                let mut seen = HashSet::new();
                let tail: Vec<_> = array(&patch["orderIds"])
                    .iter()
                    .filter_map(Value::as_str)
                    .filter(|id| self.messages.contains_key(*id) && seen.insert(*id))
                    .map(str::to_owned)
                    .collect();
                self.order
                    .retain(|id| self.messages.contains_key(id) && !seen.contains(id.as_str()));
                self.order.extend(tail);
            }
        } else if record.get("id").is_some() {
            self.upsert(record)?;
        } else {
            let mut fields = record.get_mut("$set").map(Value::take).unwrap_or(record);
            if let Some(messages) = fields.get_mut("messages") {
                self.order.clear();
                self.messages.clear();
                for msg in messages.as_array_mut().ok_or_else(invalid)?.drain(..) {
                    self.upsert(msg)?;
                }
            }
            for key in [
                "sessionId",
                "kind",
                "summary",
                "directories",
                "startTime",
                "lastUpdated",
            ] {
                if let Some(value) = fields.get_mut(key) {
                    self.header[key] = value.take();
                }
            }
        }
        Ok(())
    }
}

fn array(value: &Value) -> &[Value] {
    value.as_array().map_or(&[], Vec::as_slice)
}

fn parts<'a>(value: &'a Value, images: &mut Vec<NativeImage<'a>>) -> String {
    let mut texts = Vec::new();
    for part in value
        .as_array()
        .map_or(std::slice::from_ref(value), Vec::as_slice)
    {
        if let Some(text) = part.as_str().or_else(|| part["text"].as_str()) {
            texts.push(text);
        }
        for key in ["inlineData", "fileData"] {
            let data = &part[key];
            if images.len() >= 20
                || !data["mimeType"]
                    .as_str()
                    .is_some_and(|mime| mime.starts_with("image/"))
            {
                continue;
            }
            if let Some(data) = data["data"].as_str() {
                images.push(NativeImage::Inline {
                    data,
                    name: "image".into(),
                });
            } else if let Some(uri) = data["fileUri"]
                .as_str()
                .filter(|s| s.starts_with("file:///") || s.starts_with('/'))
            {
                images.push(images::local(uri, None));
            }
        }
    }
    texts.join("\n")
}

fn tool_text(tool: &Value) -> String {
    let mut lines = Vec::new();
    for key in [
        "name",
        "displayName",
        "args",
        "status",
        "result",
        "resultDisplay",
        "response",
    ] {
        let value = &tool[key];
        if !value.is_null() {
            let line = value
                .as_str()
                .map(str::to_owned)
                .unwrap_or_else(|| value.to_string());
            if lines.last() != Some(&line) {
                lines.push(line);
            }
        }
    }
    lines.join("\n")
}

pub(super) fn visit(
    path: &Path,
    length: u64,
    cancel: &AtomicBool,
    mut callback: impl FnMut(AgentSessionMessage, &[NativeImage<'_>]) -> AppResult<()>,
) -> AppResult<Transcript> {
    let start = Instant::now();
    check(cancel, start)?;
    if length > 64 * 1024 * 1024 {
        return Err(limit());
    }
    let mut bytes = Vec::new();
    input::open(path, Some(length), cancel)?.read_to_end(&mut bytes)?;
    let mut log = Log::default();
    let mut complete = true;
    if path.extension().is_some_and(|ext| ext == "json") {
        log.apply(json::parse(&bytes, cancel)?)?;
    } else {
        let mut budget = 128 * 1024 * 1024;
        for line in bytes.split(|byte| *byte == b'\n') {
            check(cancel, start)?;
            if line.iter().all(u8::is_ascii_whitespace) {
                continue;
            }
            match json::parse_budgeted(line, cancel, &mut budget) {
                Ok(record) => log.apply(record)?,
                Err(err) if err.code == CustomErrorCode::AgentSessionFormat.as_str() => {
                    complete = false
                }
                Err(err) => return Err(err),
            }
        }
    }
    drop(bytes);
    let header = log.header;
    if header["kind"] == "subagent" {
        return Ok(Transcript::default());
    }
    let mut out = Transcript {
        id: Some(header["sessionId"].as_str().ok_or_else(invalid)?.to_owned()),
        title: text::safe_preview(header["summary"].as_str().unwrap_or_default()),
        created: text::timestamp(&header["startTime"]),
        updated: text::timestamp(&header["lastUpdated"]),
        cwd: cwd(path, &header, cancel)?,
        complete,
        ..Default::default()
    };
    let mut results = HashSet::new();
    for id in log.order {
        check(cancel, start)?;
        let msg = log.messages.get(&id).ok_or_else(invalid)?;
        let time = text::timestamp(&msg["timestamp"]);
        let mut images = Vec::new();
        let body = parts(&msg["content"], &mut images);
        let model = msg["model"].as_str().map(str::to_owned);
        let role = match msg["type"].as_str() {
            Some("user") => {
                for part in array(&msg["content"]) {
                    let response = &part["functionResponse"];
                    if response.is_object()
                        && !response["id"]
                            .as_str()
                            .is_some_and(|id| results.contains(id))
                    {
                        emit(
                            &mut out,
                            message(SessionRole::Tool, tool_text(response), time),
                            &[],
                            cancel,
                            &mut callback,
                        )?;
                    }
                }
                if body.trim_start().starts_with("<session_context>")
                    || body
                        .trim_start()
                        .starts_with("Here is the user's editor context as a JSON object.")
                {
                    SessionRole::System
                } else {
                    SessionRole::User
                }
            }
            Some("gemini") => {
                if model.is_some() {
                    out.model.clone_from(&model);
                }
                for thought in array(&msg["thoughts"]) {
                    let raw = [thought["subject"].as_str(), thought["description"].as_str()]
                        .into_iter()
                        .flatten()
                        .collect::<Vec<_>>()
                        .join("\n");
                    let mut item = message(
                        SessionRole::Thinking,
                        raw,
                        text::timestamp(&thought["timestamp"]).or(time),
                    );
                    item.model.clone_from(&model);
                    emit(&mut out, item, &[], cancel, &mut callback)?;
                }
                for tool in array(&msg["toolCalls"]) {
                    if !tool["result"].is_null() || !tool["resultDisplay"].is_null() {
                        if let Some(id) = tool["id"].as_str() {
                            results.insert(id);
                        }
                    }
                    let mut item = message(SessionRole::Tool, tool_text(tool), time);
                    item.model.clone_from(&model);
                    emit(&mut out, item, &[], cancel, &mut callback)?;
                }
                SessionRole::Assistant
            }
            _ => SessionRole::System,
        };
        let mut item = message(role, body, time);
        item.model = model;
        emit(&mut out, item, &images, cancel, &mut callback)?;
    }
    if out.title.is_empty() {
        out.title.clone_from(&out.preview);
    }
    Ok(out)
}
