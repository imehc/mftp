//! Field numbers refer to gemini_coder.Step and its CortexStep* payloads,
//! not to the numeric step_type enum stored next to the SQLite payload.
use std::sync::atomic::AtomicBool;

use super::images::{self, NativeImage};
use super::model::{AgentSessionMessage, SessionRole};
use super::protobuf::Message;
use super::transcript::{emit, message, Transcript};
use crate::error::AppResult;

pub(super) fn timestamp(value: &Message<'_>) -> Option<f64> {
    Some(value.int(1)? as i64 as f64 * 1000. + value.int(2).unwrap_or_default() as f64 / 1e6)
}

fn attachments<'a>(value: &Message<'a>, image: u32, media: u32) -> AppResult<Vec<NativeImage<'a>>> {
    let mut result = Vec::new();
    for entry in value.children(image).take(20) {
        let entry = entry?;
        if let Some(data) = entry.text(1) {
            result.push(NativeImage::Inline {
                data,
                name: "image".into(),
            });
        } else if let Some(uri) = entry
            .text(4)
            .filter(|s| s.starts_with("file:///") || s.starts_with('/'))
        {
            result.push(images::local(uri, None));
        }
    }
    for entry in value.children(media).take(20 - result.len()) {
        let entry = entry?;
        if entry.text(1).is_some_and(|mime| mime.starts_with("image/")) {
            if let Some(bytes) = entry.values(3).next().or_else(|| entry.values(2).next()) {
                result.push(NativeImage::Bytes { bytes });
            }
        }
    }
    Ok(result)
}

fn lines<'a>(data: &Message<'a>, tags: &[u32]) -> Vec<&'a str> {
    let mut values = Vec::new();
    for &tag in tags {
        for raw in data.values(tag) {
            if let Ok(text) = std::str::from_utf8(raw) {
                if !text.trim().is_empty() && values.last() != Some(&text) {
                    values.push(text);
                }
            }
        }
    }
    values
}

fn tool_call<'a>(data: &Message<'a>) -> Vec<&'a str> {
    lines(data, &[2, 3, 4, 5])
}

fn error<'a>(data: &Message<'a>) -> Option<&'a str> {
    data.text(1)
        .or_else(|| data.text(2))
        .or_else(|| data.text(3))
}

fn tool(step: &Message<'_>, meta: &Message<'_>) -> AppResult<String> {
    let mut body = tool_call(&meta.child(4)?);
    body.extend(lines(meta, &[30, 31]));
    let tools: &[(u32, &str, &[u32])] = &[
        (28, "run_command", &[23, 25, 1, 3, 2, 4, 5, 7, 8]),
        (127, "shell_exec", &[1, 3, 4]),
        (37, "command_status", &[1, 9, 12, 3, 4]),
        (10, "code_action", &[26, 8, 27]),
        (14, "view_file", &[1, 4, 9]),
        (23, "write_to_file", &[1, 2]),
        (98, "file_change", &[1, 5]),
        (13, "grep_search", &[1, 11, 2, 3, 5]),
        (34, "find", &[1, 10, 11, 8]),
        (15, "list_directory", &[1, 2]),
        (47, "mcp_tool", &[1, 3, 8, 10]),
        (40, "read_url_content", &[1, 3, 6]),
        (42, "search_web", &[1, 3, 4, 5]),
        (140, "generic", &[]),
    ];
    for &(tag, name, fields) in tools {
        if step.values(tag).next().is_none() {
            continue;
        }
        let payload = step.child(tag)?;
        if body.first() != Some(&name) {
            body.insert(0, name);
        }
        body.extend(lines(&payload, fields));
        match tag {
            28 => {
                for field in [21, 26, 19, 20] {
                    let output = payload.child(field)?;
                    body.extend(output.text(1).or_else(|| output.text(2)));
                }
            }
            13 => {
                for item in payload.children(4) {
                    body.extend(lines(&item?, &[1, 3]));
                }
            }
            15 => {
                for item in payload.children(3) {
                    body.extend(item?.text(1));
                }
            }
            47 => body.extend(tool_call(&payload.child(2)?)),
            140 => body.extend(lines(&payload.child(2)?, &[1, 7])),
            _ => {}
        }
        break;
    }
    body.dedup();
    Ok(body.join("\n"))
}

pub(super) fn visit(
    out: &mut Transcript,
    step: &Message<'_>,
    meta: &Message<'_>,
    err: &Message<'_>,
    cancel: &AtomicBool,
    callback: &mut impl FnMut(AgentSessionMessage, &[NativeImage<'_>]) -> AppResult<()>,
) -> AppResult<()> {
    let completed = timestamp(&meta.child(8)?);
    let time = timestamp(&meta.child(1)?).or(completed);
    if let Some(end) = completed {
        out.updated = Some(out.updated.map_or(end, |old| old.max(end)));
    }
    let info = meta.child(24)?;
    if let Some(name) = info.text(8).or_else(|| info.text(20)) {
        out.model = Some(name.into());
    }
    let mut send = |role, body: String, images: &[NativeImage<'_>]| {
        let mut item = message(role, body, time);
        if matches!(
            role,
            SessionRole::Assistant | SessionRole::Thinking | SessionRole::Tool
        ) {
            item.model.clone_from(&out.model);
        }
        emit(out, item, images, cancel, callback)
    };
    if step.values(19).next().is_some() {
        let user = step.child(19)?;
        let mut body = Vec::new();
        for item in user.children(3) {
            body.extend(item?.text(1));
        }
        let body = user
            .text(1)
            .or_else(|| user.text(2))
            .map(str::to_owned)
            .unwrap_or_else(|| body.join("\n"));
        send(SessionRole::User, body, &attachments(&user, 5, 9)?)?;
    } else if step.values(20).next().is_some() {
        let response = step.child(20)?;
        if let Some(thinking) = response.text(3).or_else(|| response.text(16)) {
            send(SessionRole::Thinking, thinking.into(), &[])?;
        }
        let answer = response
            .text(8)
            .or_else(|| response.text(1))
            .unwrap_or_default();
        send(
            SessionRole::Assistant,
            answer.into(),
            &attachments(&response, 0, 20)?,
        )?;
        for call in response.children(7) {
            send(SessionRole::Tool, tool_call(&call?).join("\n"), &[])?;
        }
    } else if let Some(note) = step.child(94)?.text(2) {
        send(SessionRole::Assistant, note.into(), &[])?;
    } else {
        let raw = tool(step, meta)?;
        if !raw.is_empty() {
            send(SessionRole::Tool, raw, &[])?;
        }
        for (tag, fields) in [
            (114, &[1][..]),
            (103, &[1]),
            (93, &[1, 2, 3, 6]),
            (30, &[10, 4, 5, 6, 8]),
        ] {
            if step.values(tag).next().is_some() {
                send(
                    SessionRole::System,
                    lines(&step.child(tag)?, fields).join("\n"),
                    &[],
                )?;
            }
        }
    }
    if let Some(problem) = error(err).or(error(&step.child(24)?.child(3)?)) {
        send(SessionRole::System, problem.into(), &[])?;
    }
    Ok(())
}
