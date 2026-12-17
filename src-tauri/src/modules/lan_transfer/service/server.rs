use super::tasks::SharedTasks;
use super::LanAppearance;
use crate::modules::lan_transfer::{LanConnectedDevice, LanSharedDir};
use parking_lot::Mutex;
use std::collections::{HashMap, HashSet};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::Duration;

use super::auth::{
    is_allowed_peer_ip, session_id_from_request, AuthAttemptState, AuthorizedSession,
    PendingAuthRequest,
};
use super::browser_page;
use super::http_io::{write_response, write_response_with_headers};
use super::logging::record_access;
use crate::core::connections::Connections;

#[derive(Clone)]
pub(super) struct ServerContext {
    pub(super) device_name: String,
    pub(super) download_dir: String,
    pub(super) shares: Arc<Mutex<Vec<LanSharedDir>>>,
    pub(super) shares_version: Arc<AtomicU64>,
    pub(super) appearance: Arc<Mutex<LanAppearance>>,
    pub(super) security_mode: String,
    pub(super) default_permission: String,
    pub(super) max_concurrent_transfers: usize,
    pub(super) trusted_ips: Vec<String>,
    pub(super) confirmation_code: Option<String>,
    pub(super) authorized_tokens: Arc<Mutex<HashMap<String, AuthorizedSession>>>,
    pub(super) blocked_sessions: Arc<Mutex<HashSet<String>>>,
    pub(super) pending_auth: Arc<Mutex<HashMap<String, PendingAuthRequest>>>,
    pub(super) devices: Arc<Mutex<HashMap<String, LanConnectedDevice>>>,
    pub(super) tasks: SharedTasks,
    pub(super) active_transfers: Arc<Mutex<usize>>,
    pub(super) auth_attempts: Arc<Mutex<HashMap<String, AuthAttemptState>>>,
    pub(super) db_path: std::path::PathBuf,
    pub(super) diagnostics: Arc<crate::core::diagnostics::Diagnostics>,
}

const MAX_CONNECTIONS: usize = 64;

pub(super) fn run_http_server(
    listener: TcpListener,
    stop: Arc<AtomicBool>,
    context: ServerContext,
) {
    let context = Arc::new(context);
    let mut connections = Connections::default();
    while !stop.load(Ordering::SeqCst) {
        connections.reap();
        match listener.accept() {
            Ok((mut stream, addr)) => {
                if stop.load(Ordering::SeqCst) {
                    break;
                }
                connections.reap();
                if connections.len() >= MAX_CONNECTIONS {
                    let _ = write_response(
                        &mut stream,
                        "503 Service Unavailable",
                        "text/plain; charset=utf-8",
                        b"Too many concurrent connections",
                    );
                    continue;
                }
                let peer_ip = addr.ip().to_string();
                let context = context.clone();
                if let Err(error) = connections.spawn(stream, move |mut stream| {
                    handle_connection(&mut stream, peer_ip, &context);
                    // Send TCP FIN immediately even while `Connections` holds a clone
                    // of the socket until the next `reap()`.
                    let _ = stream.shutdown(std::net::Shutdown::Write);
                }) {
                    crate::runtime_log!("failed to start LAN connection worker: {error}");
                }
            }
            Err(error) if error.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                thread::sleep(Duration::from_millis(10));
            }
            Err(_) => thread::sleep(Duration::from_millis(120)),
        }
    }
    // Refuse new clients before waking and draining the accepted connections.
    drop(listener);
    drop(connections);
}

fn handle_connection(stream: &mut TcpStream, peer_ip: String, context: &ServerContext) {
    let request = match super::http_request::read_from_stream(stream) {
        Ok(Some(request)) => request,
        Ok(None) => return,
        Err(error) => {
            let mut recorder = context.diagnostics.begin("lan", "request", &peer_ip);
            if let Some(log) = recorder.as_mut() {
                log.transport_error(&error);
            }
            super::diagnostics::run_with_recorder(recorder, || {
                super::diagnostics::record_error(&error);
                let _ = super::http_error::write_error(stream, &error);
            });
            return;
        }
    };
    let initial_body = request.body;
    let request = request.head;
    let first_line = request.lines().next().unwrap_or_default();
    let recorder = super::diagnostics::classify_action(first_line, &peer_ip, &request, context)
        .and_then(|action| {
            super::diagnostics::begin_request(
                &context.diagnostics,
                action,
                &peer_ip,
                &request,
                context.confirmation_code.as_deref(),
            )
        });
    super::diagnostics::run_with_recorder(recorder, || {
        dispatch_request(
            stream,
            &peer_ip,
            &request,
            first_line,
            &initial_body,
            context,
        );
    });
}

fn dispatch_request(
    stream: &mut TcpStream,
    peer_ip: &str,
    request: &str,
    first_line: &str,
    initial_body: &[u8],
    context: &ServerContext,
) {
    if !is_allowed_peer_ip(peer_ip) {
        record_access(
            &context.db_path,
            peer_ip,
            "request",
            "denied",
            Some("non-lan ip"),
        );
        let _ = write_response(stream, "403 Forbidden", "text/plain", b"Forbidden");
        return;
    }
    if let Some(reason) = reject_untrusted_browser_request(request, first_line) {
        record_access(&context.db_path, peer_ip, "request", "denied", Some(reason));
        let _ = write_response(stream, "403 Forbidden", "text/plain", b"Forbidden");
        return;
    }
    if let Some(session_id) = session_id_from_request(request, &context.security_mode, peer_ip) {
        if context.blocked_sessions.lock().contains(&session_id) {
            record_access(
                &context.db_path,
                peer_ip,
                "request",
                "denied",
                Some("disconnected"),
            );
            let _ = write_response(stream, "403 Forbidden", "text/plain", b"Disconnected");
            return;
        }
    }
    if first_line.starts_with("GET / ") || first_line.starts_with("GET /index.html ") {
        let appearance = context.appearance.lock().clone();
        let html =
            browser_page::browser_home(&context.device_name, &context.security_mode, &appearance);
        let _ = write_response_with_headers(
            stream,
            "200 OK",
            "text/html; charset=utf-8",
            &["Cache-Control: no-store\r\n".to_string()],
            html.as_bytes(),
        );
    } else if first_line.starts_with("GET /browser.css ") {
        let _ = write_response_with_headers(
            stream,
            "200 OK",
            "text/css; charset=utf-8",
            &["Cache-Control: no-store\r\n".to_string()],
            super::browser_client::BROWSER_CSS.as_bytes(),
        );
    } else if first_line.starts_with("GET /browser.js ") {
        let _ = write_response_with_headers(
            stream,
            "200 OK",
            "application/javascript; charset=utf-8",
            &["Cache-Control: no-store\r\n".to_string()],
            super::browser_client::BROWSER_JS.as_bytes(),
        );
    } else if super::access_routes::handle(stream, request, first_line, peer_ip, context)
        || super::browse_routes::handle(stream, request, first_line, peer_ip, context)
    {
    } else if first_line.starts_with("HEAD /download?") {
        let shares = context.shares.lock().clone();
        super::download_handlers::handle_download_head(
            stream,
            super::download_handlers::DownloadContext {
                request,
                first_line,
                peer_ip,
                shares: &shares,
                security_mode: &context.security_mode,
                default_permission: &context.default_permission,
                trusted_ips: &context.trusted_ips,
                authorized_tokens: &context.authorized_tokens,
                devices: &context.devices,
                tasks: &context.tasks,
                active_transfers: &context.active_transfers,
                max_concurrent_transfers: context.max_concurrent_transfers,
                db_path: &context.db_path,
            },
        );
    } else if first_line.starts_with("GET /download?") {
        let shares = context.shares.lock().clone();
        super::download_handlers::handle_download(
            stream,
            super::download_handlers::DownloadContext {
                request,
                first_line,
                peer_ip,
                shares: &shares,
                security_mode: &context.security_mode,
                default_permission: &context.default_permission,
                trusted_ips: &context.trusted_ips,
                authorized_tokens: &context.authorized_tokens,
                devices: &context.devices,
                tasks: &context.tasks,
                active_transfers: &context.active_transfers,
                max_concurrent_transfers: context.max_concurrent_transfers,
                db_path: &context.db_path,
            },
        );
    } else if super::upload_routes::handle(
        stream,
        request,
        first_line,
        peer_ip,
        initial_body,
        context,
    ) {
    } else {
        let _ = write_response(
            stream,
            "404 Not Found",
            "text/plain; charset=utf-8",
            b"Not found",
        );
    }
}

fn header_value<'a>(request: &'a str, target_name: &str) -> Option<&'a str> {
    request.lines().skip(1).find_map(|line| {
        let (name, value) = line.split_once(':')?;
        name.trim()
            .eq_ignore_ascii_case(target_name)
            .then_some(value.trim())
    })
}

fn host_without_port(host: &str) -> Option<&str> {
    let trimmed = host.trim();
    if trimmed.is_empty() {
        return None;
    }
    if let Some(rest) = trimmed.strip_prefix('[') {
        let (addr, suffix) = rest.split_once(']')?;
        if !suffix.is_empty()
            && !suffix
                .strip_prefix(':')
                .is_some_and(|port| port.parse::<u16>().is_ok())
        {
            return None;
        }
        return Some(addr);
    }
    match trimmed.rsplit_once(':') {
        Some((addr, port)) if !addr.contains(':') && port.parse::<u16>().is_ok() => Some(addr),
        _ => Some(trimmed),
    }
}

fn is_allowed_host_header(host: &str) -> bool {
    let Some(hostname) = host_without_port(host) else {
        return false;
    };
    hostname.eq_ignore_ascii_case("localhost") || is_allowed_peer_ip(hostname)
}

fn origin_matches_host(origin: &str, host: Option<&str>) -> bool {
    let Some(host) = host else {
        return false;
    };
    let Ok(parsed) = url::Url::parse(origin) else {
        return false;
    };
    if !matches!(parsed.scheme(), "http" | "https") {
        return false;
    }
    let Some(origin_host) = parsed.host_str() else {
        return false;
    };
    let origin_authority = match parsed.port() {
        Some(port) => format!("{origin_host}:{port}"),
        None => origin_host.to_string(),
    };
    origin_authority.eq_ignore_ascii_case(host.trim())
}

/// Block DNS rebinding (`Host` mismatch) and cross-origin CSRF (`Origin`, `Sec-Fetch-Site`,
/// and custom header enforcement on mutating `POST` requests).
fn reject_untrusted_browser_request(request: &str, first_line: &str) -> Option<&'static str> {
    let host = header_value(request, "host");
    if let Some(host_value) = host {
        if !is_allowed_host_header(host_value) {
            return Some("invalid host");
        }
    }
    let is_post = first_line.starts_with("POST ");
    let is_api_or_download = first_line
        .split_whitespace()
        .nth(1)
        .is_some_and(|target| target.starts_with("/api/") || target.starts_with("/download"));
    if let Some(origin) = header_value(request, "origin") {
        if !origin_matches_host(origin, host) {
            return Some("cross-origin");
        }
    }
    if (is_post || is_api_or_download)
        && header_value(request, "sec-fetch-site").is_some_and(|site| {
            !site.eq_ignore_ascii_case("same-origin") && !site.eq_ignore_ascii_case("none")
        })
    {
        return Some("cross-site");
    }
    if is_post && header_value(request, "x-mftp-request") != Some("1") {
        return Some("missing csrf header");
    }
    None
}

#[cfg(test)]
#[path = "server_tests.rs"]
mod tests;
