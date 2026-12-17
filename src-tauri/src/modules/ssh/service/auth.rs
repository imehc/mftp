use super::super::known_hosts;
use super::diagnostics::{call, unit};
use super::transport::{ManagedSession, Watchdog};
use super::types::{AuthMaterial, AuthMethod};
use crate::error::{AppError, AppResult, CustomErrorCode};
use crate::modules::hosts::model::AuthType;
use serde_json::json;
use ssh2::{ErrorCode, Session};
use std::env;
use std::fs;
use std::path::PathBuf;

pub(super) const SSH_OPERATION_TIMEOUT_MS: u32 = 30_000;

const SFTP_KEEPALIVE_INTERVAL_SECS: u32 = 15;

/// Map stored host credentials to an auth method. The private key is resolved
/// lazily, so password hosts never read the key store and a key host without a
/// selected key fails before any lookup.
pub(crate) fn auth_method(
    auth_type: &AuthType,
    password: Option<&str>,
    key_id: Option<&str>,
    private_key: impl FnOnce(&str) -> AppResult<String>,
    passphrase: Option<String>,
) -> AppResult<AuthMethod> {
    match auth_type {
        AuthType::Password => Ok(AuthMethod::Password(
            password
                .filter(|value| !value.is_empty())
                .map(str::to_string),
        )),
        AuthType::Key => {
            let key_id =
                key_id.ok_or_else(|| AppError::custom(CustomErrorCode::SshKeyNotSelected))?;
            Ok(AuthMethod::Key {
                private_key: private_key(key_id)?,
                passphrase,
            })
        }
    }
}

/// Open + authenticate a blocking ssh2 session.
pub(super) fn connect(mat: &AuthMaterial) -> AppResult<ManagedSession> {
    let watchdog = Watchdog::new()?;
    let transport = watchdog.transport.clone();
    let result = connect_session(mat, &transport);
    transport.check()?;
    result.map(|session| ManagedSession::new(session, watchdog))
}

fn connect_session(
    mat: &AuthMaterial,
    transport: &super::transport::Transport,
) -> AppResult<Session> {
    let tcp = super::connect_network::connect_tcp(&mat.host, mat.port, transport)?;
    let mut sess = Session::new()?;
    sess.set_timeout(SSH_OPERATION_TIMEOUT_MS);
    sess.set_tcp_stream(tcp);
    call("ssh.handshake", json!({}), || sess.handshake(), unit)?;
    transport.check()?;
    verify_host_key(&sess, mat)?;
    match &mat.method {
        AuthMethod::Password(Some(pw)) => {
            call(
                "ssh.authenticate",
                json!({"method":"password","username":mat.username,"password":"[REDACTED]"}),
                || sess.userauth_password(&mat.username, pw),
                unit,
            )?;
        }
        AuthMethod::Password(None) => authenticate_with_local_defaults(&sess, mat, transport)?,
        AuthMethod::Key {
            private_key,
            passphrase,
        } => {
            call(
                "ssh.authenticate",
                json!({"method":"publicKey","username":mat.username,"privateKey":"[REDACTED]","passphrase":passphrase.as_ref().map(|_|"[REDACTED]")}),
                || {
                    sess.userauth_pubkey_memory(
                        &mat.username,
                        None,
                        private_key,
                        passphrase.as_deref(),
                    )
                },
                unit,
            )?;
        }
    }
    if !sess.authenticated() {
        return Err(ssh2::Error::from_errno(ErrorCode::Session(-18)).into());
    }
    sess.set_keepalive(true, SFTP_KEEPALIVE_INTERVAL_SECS);
    Ok(sess)
}

fn verify_host_key(sess: &Session, mat: &AuthMaterial) -> AppResult<()> {
    let (key_bytes, key_kind) = sess
        .host_key()
        .ok_or_else(|| AppError::custom(CustomErrorCode::SshHostKeyUnavailable))?;
    let key_type = known_hosts::key_type_name(key_kind);
    let fingerprint = known_hosts::compute_fingerprint(key_bytes);
    call(
        "ssh.verifyHostKey",
        json!({
            "host": mat.host,
            "port": mat.port,
            "keyType": key_type,
            "fingerprint": fingerprint,
        }),
        || {
            mat.host_key_verifier
                .verify(&mat.host, mat.port, key_type, key_bytes)
        },
        unit,
    )
}

fn authenticate_with_local_defaults(
    sess: &Session,
    mat: &AuthMaterial,
    transport: &super::transport::Transport,
) -> AppResult<()> {
    let mut last_error = None;
    let mut attempts = 1;
    #[cfg(unix)]
    let agent_result = super::agent_bridge::authenticate(sess, &mat.username, transport);
    #[cfg(not(unix))]
    let agent_result = call(
        "ssh.authenticate",
        json!({"method":"agent","username":mat.username}),
        || sess.userauth_agent(&mat.username),
        unit,
    )
    .map_err(AppError::from);
    match agent_result {
        Ok(()) if sess.authenticated() => return Ok(()),
        Ok(()) => {}
        Err(error) => last_error = Some(error),
    }
    transport.check()?;
    for path in local_identity_candidates(&mat.identity_files) {
        transport.check()?;
        if !path.exists() {
            continue;
        }
        attempts += 1;
        match call(
            "ssh.authenticate",
            json!({"method":"identityFile","username":mat.username,"path":super::diagnostics::path(&path)}),
            || sess.userauth_pubkey_file(&mat.username, None, &path, None),
            unit,
        ) {
            Ok(()) if sess.authenticated() => return Ok(()),
            Ok(()) => {}
            Err(error) => last_error = Some(AppError::from(error)),
        }
    }
    // Preserve the last library failure without aggregating identity paths or
    // authentication inputs into the diagnostic sent across IPC.
    Err(last_error
        .unwrap_or_else(|| AppError::custom(CustomErrorCode::SshNoAuthMethod))
        .context("Authenticating with local SSH credentials")
        .with_arg("attempts", attempts))
}

#[derive(Default)]
struct SshHostConfig {
    hostname: Option<String>,
    port: Option<u16>,
    user: Option<String>,
    identity_files: Vec<PathBuf>,
}

pub fn resolve_auth_material(mut mat: AuthMaterial) -> AppResult<AuthMaterial> {
    let original_host = mat.host.clone();
    if let Some(config) = read_ssh_config_for_host(&original_host) {
        if mat.username.trim().is_empty() {
            if let Some(user) = config.user {
                mat.username = expand_ssh_tokens(&user, &original_host, "");
            }
        }
        if let Some(hostname) = config.hostname {
            mat.host = expand_ssh_tokens(&hostname, &original_host, &mat.username);
        }
        if let Some(port) = config.port {
            mat.port = port;
        }
        mat.identity_files = config.identity_files;
    }

    if mat.username.trim().is_empty() {
        mat.username = local_username()?;
    }

    Ok(mat)
}

fn read_ssh_config_for_host(host: &str) -> Option<SshHostConfig> {
    let path = dirs::home_dir()?.join(".ssh/config");
    let raw = fs::read_to_string(path).ok()?;
    let mut config = SshHostConfig::default();
    let mut active = true;

    for raw_line in raw.lines() {
        let Some((key, value)) = parse_ssh_config_line(raw_line) else {
            continue;
        };
        let key = key.to_ascii_lowercase();
        if key == "host" {
            active = host_patterns_match(&value, host);
            continue;
        }
        if !active {
            continue;
        }

        match key.as_str() {
            "hostname" if config.hostname.is_none() => {
                config.hostname = Some(value);
            }
            "port" if config.port.is_none() => {
                config.port = value.parse::<u16>().ok();
            }
            "user" if config.user.is_none() => {
                config.user = Some(value);
            }
            "identityfile" => {
                let user = config.user.as_deref().unwrap_or("");
                config
                    .identity_files
                    .push(expand_identity_path(&value, host, user));
            }
            _ => {}
        }
    }

    Some(config)
}

fn parse_ssh_config_line(line: &str) -> Option<(String, String)> {
    let line = strip_ssh_comment(line).trim();
    if line.is_empty() {
        return None;
    }

    let first_ws = line
        .char_indices()
        .find(|(_, ch)| ch.is_whitespace())
        .map(|(idx, ch)| (idx, idx + ch.len_utf8()));
    let first_eq = line.find('=');
    let (key, value) = match (first_eq, first_ws) {
        (Some(eq), Some((ws, _))) if eq < ws => (&line[..eq], &line[eq + 1..]),
        (Some(eq), None) => (&line[..eq], &line[eq + 1..]),
        (_, Some((ws, ws_end))) => (&line[..ws], &line[ws_end..]),
        _ => return None,
    };

    Some((key.trim().to_string(), unquote_ssh_value(value.trim())))
}

fn strip_ssh_comment(line: &str) -> &str {
    let mut single = false;
    let mut double = false;
    for (idx, ch) in line.char_indices() {
        match ch {
            '\'' if !double => single = !single,
            '"' if !single => double = !double,
            '#' if !single && !double => return &line[..idx],
            _ => {}
        }
    }
    line
}

fn unquote_ssh_value(value: &str) -> String {
    if value.len() >= 2 {
        let bytes = value.as_bytes();
        if (bytes[0] == b'"' && bytes[value.len() - 1] == b'"')
            || (bytes[0] == b'\'' && bytes[value.len() - 1] == b'\'')
        {
            return value[1..value.len() - 1].to_string();
        }
    }
    value.to_string()
}

fn host_patterns_match(patterns: &str, host: &str) -> bool {
    let mut matched = false;
    for pattern in patterns.split_whitespace() {
        if let Some(negated) = pattern.strip_prefix('!') {
            if wildcard_match(negated, host) {
                return false;
            }
        } else if wildcard_match(pattern, host) {
            matched = true;
        }
    }
    matched
}

fn wildcard_match(pattern: &str, text: &str) -> bool {
    let pattern = pattern.to_ascii_lowercase();
    let text = text.to_ascii_lowercase();
    wildcard_match_bytes(pattern.as_bytes(), text.as_bytes())
}

fn wildcard_match_bytes(pattern: &[u8], text: &[u8]) -> bool {
    if pattern.is_empty() {
        return text.is_empty();
    }

    match pattern[0] {
        b'*' => {
            wildcard_match_bytes(&pattern[1..], text)
                || (!text.is_empty() && wildcard_match_bytes(pattern, &text[1..]))
        }
        b'?' => !text.is_empty() && wildcard_match_bytes(&pattern[1..], &text[1..]),
        ch => !text.is_empty() && ch == text[0] && wildcard_match_bytes(&pattern[1..], &text[1..]),
    }
}

fn expand_identity_path(value: &str, host: &str, user: &str) -> PathBuf {
    let expanded = expand_ssh_tokens(value, host, user);
    if let Some(home) = dirs::home_dir() {
        if expanded == "~" {
            return home;
        }
        if let Some(rest) = expanded
            .strip_prefix("~/")
            .or_else(|| expanded.strip_prefix("~\\"))
        {
            return home.join(rest);
        }
    }
    PathBuf::from(expanded)
}

fn expand_ssh_tokens(value: &str, host: &str, user: &str) -> String {
    let local_user = local_username().unwrap_or_else(|_| String::new());
    let home = dirs::home_dir()
        .map(|path| path.to_string_lossy().to_string())
        .unwrap_or_default();
    value
        .replace("%h", host)
        .replace("%n", host)
        .replace("%r", user)
        .replace("%u", &local_user)
        .replace("%d", &home)
}

fn local_username() -> AppResult<String> {
    env::var("USER")
        .or_else(|_| env::var("USERNAME"))
        .map_err(|_| AppError::custom(CustomErrorCode::SshUsernameUnavailable))
}

fn local_identity_candidates(configured: &[PathBuf]) -> Vec<PathBuf> {
    let mut paths = configured.to_vec();
    if let Some(home) = dirs::home_dir() {
        let ssh_dir = home.join(".ssh");
        for name in [
            "id_ed25519",
            "id_ecdsa",
            "id_ecdsa_sk",
            "id_ed25519_sk",
            "id_rsa",
            "id_dsa",
        ] {
            let path = ssh_dir.join(name);
            if !paths.iter().any(|item| item == &path) {
                paths.push(path);
            }
        }
    }
    paths
}

#[cfg(test)]
#[path = "auth_tests.rs"]
mod tests;
