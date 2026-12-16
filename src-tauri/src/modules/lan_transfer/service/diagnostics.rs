//! Inbound HTTP execution diagnostics for the LAN transfer server.
//!
//! Captures real request lines, headers, response statuses and transport errors
//! while redacting confirmation codes and session tokens and omitting raw file
//! transfer payloads.

use super::auth::{is_allowed_peer_ip, session_id_from_request};
use super::file_ops::request_query_param;
use super::server::ServerContext;
use crate::core::diagnostics::{context, DiagnosticBodyEnd, DiagnosticRecorder, Diagnostics};
use crate::error::AppError;
use serde_json::json;
use std::cell::RefCell;

thread_local! {
    static LAST_ERROR: RefCell<Option<AppError>> = const { RefCell::new(None) };
}

pub(super) fn classify_action(
    first_line: &str,
    peer_ip: &str,
    request_head: &str,
    context: &ServerContext,
) -> Option<&'static str> {
    if !is_allowed_peer_ip(peer_ip) {
        return Some("request");
    }
    if let Some(session_id) = session_id_from_request(request_head, &context.security_mode, peer_ip)
    {
        if context.blocked_sessions.lock().contains(&session_id) {
            return Some("request");
        }
    }
    if first_line.starts_with("GET / ")
        || first_line.starts_with("GET /index.html ")
        || first_line.starts_with("GET /browser.css ")
        || first_line.starts_with("GET /browser.js ")
        || first_line.starts_with("GET /api/status ")
        || first_line.starts_with("GET /api/tasks ")
        || first_line.starts_with("GET /api/access-decision?")
    {
        return None;
    }
    if first_line.starts_with("POST /api/authorize?") {
        Some("authorize")
    } else if first_line.starts_with("POST /api/request-access?") {
        Some("authorize_request")
    } else if first_line.starts_with("GET /api/shares ") {
        Some("shares")
    } else if first_line.starts_with("GET /api/browse?") {
        Some("browse")
    } else if first_line.starts_with("HEAD /download?") {
        Some("download_head")
    } else if first_line.starts_with("GET /download?") {
        Some("download")
    } else if first_line.starts_with("GET /api/upload-exists?")
        || first_line.starts_with("GET /api/upload-offset?")
    {
        Some("upload_check")
    } else if first_line.starts_with("POST /api/upload?") {
        Some("upload")
    } else {
        Some("request")
    }
}

pub(super) fn begin_request(
    diagnostics: &Diagnostics,
    action: &str,
    peer_ip: &str,
    request_head: &str,
    confirmation_code: Option<&str>,
) -> Option<DiagnosticRecorder> {
    let mut recorder = diagnostics.begin("lan", action, peer_ip)?;
    if let Some(code) = confirmation_code.filter(|value| !value.is_empty()) {
        recorder.add_secret(code);
    }
    let first_line = request_head.lines().next().unwrap_or_default();
    if let Some(code) = request_query_param(first_line, "code").filter(|value| !value.is_empty()) {
        recorder.add_secret(&code);
    }
    let (method, target) = parse_request_line(first_line);
    let headers = parse_headers(request_head);
    for (name, value) in &headers {
        if let Ok(text) = std::str::from_utf8(value) {
            if name.eq_ignore_ascii_case("cookie") {
                register_cookie_tokens(&mut recorder, text);
            } else if name.eq_ignore_ascii_case("authorization") {
                recorder.add_secret(text);
                if let Some(token) = text.strip_prefix("Bearer ") {
                    recorder.add_secret(token);
                }
            }
        }
    }
    recorder.http_request(method, target, headers, &[]);
    if action == "upload" {
        recorder.protocol_event(&json!({
            "requestBodyCaptured": false,
            "reason": "file payload not captured",
        }));
    }
    Some(recorder)
}

pub(super) fn run_with_recorder(recorder: Option<DiagnosticRecorder>, operation: impl FnOnce()) {
    set_last_error(None);
    let _ = context::run(recorder, || {
        operation();
        match take_last_error() {
            Some(error) => Err(error),
            None => Ok(()),
        }
    });
}

#[cfg(not(test))]
pub(super) fn current_operation_id() -> Option<String> {
    context::record(|log| log.id().to_owned())
}

pub(super) fn record_error(error: &AppError) {
    LAST_ERROR.with(|slot| {
        if let Ok(mut slot) = slot.try_borrow_mut() {
            if slot.is_none() {
                *slot = Some(error.clone());
            }
        }
    });
}

pub(super) fn record_response(
    status_line: &str,
    content_type: &str,
    content_length: Option<u64>,
    extra_headers: &[String],
    body: Option<&[u8]>,
    write_result: &std::io::Result<()>,
) {
    let status = parse_status_code(status_line);
    context::record(|log| {
        let mut headers = vec![("Content-Type".to_string(), content_type.as_bytes().to_vec())];
        if let Some(length) = content_length {
            headers.push((
                "Content-Length".to_string(),
                length.to_string().into_bytes(),
            ));
        }
        for raw in extra_headers {
            if let Some((name, value)) = parse_header_line(raw) {
                if name.eq_ignore_ascii_case("set-cookie") {
                    register_cookie_tokens(log, value);
                }
                headers.push((name.to_string(), value.as_bytes().to_vec()));
            }
        }
        log.http_response(status, headers);
        if let Some(body) = body {
            log.response_bytes(body);
        }
        log.response_end(if write_result.is_ok() {
            DiagnosticBodyEnd::Complete
        } else {
            DiagnosticBodyEnd::Interrupted
        });
        if let Err(error) = write_result {
            log.transport_error(error);
        }
    });
    if let Err(error) = write_result {
        record_error(&AppError::external("lan:http_write", error.to_string()));
    } else if status >= 400 {
        record_error(
            &AppError::external("lan:http_status", format!("LAN HTTP {status_line}"))
                .with_arg("status", status),
        );
    }
}

#[allow(clippy::too_many_arguments)]
pub(super) fn record_file_response(
    partial: bool,
    content_type: &str,
    range_start: u64,
    range_end: u64,
    range_len: u64,
    content_length: u64,
    extra_headers: &[String],
    task_id: &str,
    write_result: &std::io::Result<()>,
) {
    let status = if partial { 206 } else { 200 };
    context::record(|log| {
        log.correlation(task_id);
        let mut headers = vec![
            ("Content-Type".to_string(), content_type.as_bytes().to_vec()),
            (
                "Content-Length".to_string(),
                range_len.to_string().into_bytes(),
            ),
            ("Accept-Ranges".to_string(), b"bytes".to_vec()),
        ];
        if partial {
            headers.push((
                "Content-Range".to_string(),
                format!("bytes {range_start}-{range_end}/{content_length}").into_bytes(),
            ));
        }
        for raw in extra_headers {
            if let Some((name, value)) = parse_header_line(raw) {
                headers.push((name.to_string(), value.as_bytes().to_vec()));
            }
        }
        log.http_response(status, headers);
        if write_result.is_ok() {
            log.response_omitted_bytes(usize::try_from(range_len).unwrap_or(usize::MAX));
        }
        log.response_end(if write_result.is_ok() {
            DiagnosticBodyEnd::Complete
        } else {
            DiagnosticBodyEnd::Interrupted
        });
        log.protocol_event(&json!({
            "bodyCaptured": false,
            "reason": "file payload not captured",
            "bytes": range_len,
            "partial": partial,
        }));
        if let Err(error) = write_result {
            log.transport_error(error);
        }
    });
    if let Err(error) = write_result {
        record_error(&AppError::external("lan:http_write", error.to_string()));
    }
}

pub(super) fn record_upload_transfer(task_id: &str, offset: u64, length: u64) {
    context::record(|log| {
        log.correlation(task_id);
        log.protocol_event(&json!({
            "uploadedBytes": length,
            "offset": offset,
        }));
    });
}

fn set_last_error(error: Option<AppError>) {
    LAST_ERROR.with(|slot| {
        if let Ok(mut slot) = slot.try_borrow_mut() {
            *slot = error;
        }
    });
}

fn take_last_error() -> Option<AppError> {
    LAST_ERROR.with(|slot| slot.try_borrow_mut().ok().and_then(|mut slot| slot.take()))
}

fn parse_request_line(first_line: &str) -> (&str, &str) {
    let mut parts = first_line.split_whitespace();
    let method = parts.next().unwrap_or("");
    let target = parts.next().unwrap_or("");
    (method, target)
}

fn parse_headers(request_head: &str) -> Vec<(String, Vec<u8>)> {
    request_head
        .lines()
        .skip(1)
        .take_while(|line| !line.is_empty())
        .filter_map(parse_header_line)
        .map(|(name, value)| (name.to_string(), value.as_bytes().to_vec()))
        .collect()
}

fn parse_header_line(line: &str) -> Option<(&str, &str)> {
    let (name, value) = line.trim_end_matches(['\r', '\n']).split_once(':')?;
    let name = name.trim();
    if name.is_empty() {
        return None;
    }
    Some((name, value.trim()))
}

fn parse_status_code(status_line: &str) -> u16 {
    status_line
        .split_whitespace()
        .next()
        .and_then(|code| code.parse::<u16>().ok())
        .unwrap_or(0)
}

fn register_cookie_tokens(recorder: &mut DiagnosticRecorder, header_value: &str) {
    for part in header_value.split(';') {
        if let Some((name, value)) = part.trim().split_once('=') {
            let value = value.trim();
            if name.trim() == "mftp_token" && !value.is_empty() {
                recorder.add_secret(value);
            }
        }
    }
}

#[cfg(test)]
#[path = "diagnostics_tests.rs"]
mod tests;
