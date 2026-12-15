//! SSH host key verification (TOFU / `known_hosts`) backed by SQLite.
//!
//! Host keys are checked immediately after the SSH transport handshake and
//! before any authentication credential (password, agent signature, or private
//! key) is ever sent to the remote server.

use base64::engine::general_purpose::{STANDARD, STANDARD_NO_PAD};
use base64::Engine as _;
use rusqlite::{params, Connection, OptionalExtension, Row};
use sha2::{Digest, Sha256};

use super::model::{SshKnownHost, SshKnownHostInput};
use crate::error::{AppError, AppResult, CustomErrorCode};
use crate::storage::{now_ms, Storage};

const MAX_HOST_KEY_BYTES: usize = 16 * 1024;

pub(crate) fn init_schema(conn: &Connection) -> AppResult<()> {
    conn.execute_batch(
        r#"
        CREATE TABLE IF NOT EXISTS ssh_known_hosts (
            host TEXT NOT NULL,
            port INTEGER NOT NULL,
            key_type TEXT NOT NULL,
            fingerprint TEXT NOT NULL,
            public_key TEXT NOT NULL,
            trusted_at INTEGER NOT NULL,
            PRIMARY KEY (host, port)
        );
        "#,
    )?;
    Ok(())
}

pub(crate) fn normalize_host(host: &str) -> String {
    host.trim().to_ascii_lowercase()
}

pub(crate) fn key_type_name(kind: ssh2::HostKeyType) -> &'static str {
    match kind {
        ssh2::HostKeyType::Rsa => "ssh-rsa",
        ssh2::HostKeyType::Dss => "ssh-dss",
        ssh2::HostKeyType::Ecdsa256 => "ecdsa-sha2-nistp256",
        ssh2::HostKeyType::Ecdsa384 => "ecdsa-sha2-nistp384",
        ssh2::HostKeyType::Ecdsa521 => "ecdsa-sha2-nistp521",
        ssh2::HostKeyType::Ed25519 => "ssh-ed25519",
        ssh2::HostKeyType::Unknown => "unknown",
    }
}

/// OpenSSH-compatible SHA-256 fingerprint (`SHA256:<unpadded base64>`).
pub(crate) fn compute_fingerprint(public_key_bytes: &[u8]) -> String {
    let digest = Sha256::digest(public_key_bytes);
    format!("SHA256:{}", STANDARD_NO_PAD.encode(digest))
}

pub(crate) fn encode_public_key(public_key_bytes: &[u8]) -> String {
    STANDARD.encode(public_key_bytes)
}

/// Host key verification policy injected into `AuthMaterial`.
pub trait HostKeyVerifier: Send + Sync {
    fn verify(&self, host: &str, port: u16, key_type: &str, key_bytes: &[u8]) -> AppResult<()>;
}

fn row_to_known_host(row: &Row<'_>) -> rusqlite::Result<SshKnownHost> {
    Ok(SshKnownHost {
        host: row.get(0)?,
        port: row.get::<_, u16>(1)?,
        key_type: row.get(2)?,
        fingerprint: row.get(3)?,
        public_key: row.get(4)?,
        trusted_at: row.get(5)?,
    })
}

#[derive(Clone)]
pub(crate) struct KnownHostsRepository {
    storage: Storage,
}

impl KnownHostsRepository {
    pub(crate) fn new(storage: Storage) -> Self {
        Self { storage }
    }

    pub(crate) fn list(&self) -> AppResult<Vec<SshKnownHost>> {
        let conn = self.storage.conn()?;
        let mut stmt = conn.prepare(
            r#"
            SELECT host, port, key_type, fingerprint, public_key, trusted_at
            FROM ssh_known_hosts
            ORDER BY trusted_at DESC, host ASC, port ASC
            "#,
        )?;
        let rows = stmt
            .query_map([], row_to_known_host)?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub(crate) fn find(&self, host: &str, port: u16) -> AppResult<Option<SshKnownHost>> {
        let normalized = normalize_host(host);
        let conn = self.storage.conn()?;
        conn.query_row(
            r#"
            SELECT host, port, key_type, fingerprint, public_key, trusted_at
            FROM ssh_known_hosts
            WHERE host = ?1 AND port = ?2
            "#,
            params![normalized, port],
            row_to_known_host,
        )
        .optional()
        .map_err(AppError::from)
    }

    pub(crate) fn trust(&self, input: SshKnownHostInput) -> AppResult<SshKnownHost> {
        let host = normalize_host(&input.host);
        let key_type = input.key_type.trim().to_string();
        let raw_key = STANDARD
            .decode(input.public_key.trim())
            .map_err(|_| AppError::custom(CustomErrorCode::SshKnownHostInvalid))?;
        if host.is_empty()
            || input.port == 0
            || key_type.is_empty()
            || raw_key.is_empty()
            || raw_key.len() > MAX_HOST_KEY_BYTES
        {
            return Err(AppError::custom(CustomErrorCode::SshKnownHostInvalid));
        }
        let fingerprint = compute_fingerprint(&raw_key);
        if fingerprint != input.fingerprint.trim() {
            return Err(AppError::custom(CustomErrorCode::SshKnownHostInvalid));
        }
        let public_key = encode_public_key(&raw_key);
        let trusted_at = now_ms();
        let conn = self.storage.conn()?;
        conn.execute(
            r#"
            INSERT INTO ssh_known_hosts(host, port, key_type, fingerprint, public_key, trusted_at)
            VALUES(?1, ?2, ?3, ?4, ?5, ?6)
            ON CONFLICT(host, port) DO UPDATE SET
                key_type = excluded.key_type,
                fingerprint = excluded.fingerprint,
                public_key = excluded.public_key,
                trusted_at = excluded.trusted_at
            "#,
            params![
                host,
                input.port,
                key_type,
                fingerprint,
                public_key,
                trusted_at
            ],
        )?;
        Ok(SshKnownHost {
            host,
            port: input.port,
            key_type,
            fingerprint,
            public_key,
            trusted_at,
        })
    }

    pub(crate) fn delete(&self, host: &str, port: u16) -> AppResult<()> {
        let normalized = normalize_host(host);
        let conn = self.storage.conn()?;
        conn.execute(
            "DELETE FROM ssh_known_hosts WHERE host = ?1 AND port = ?2",
            params![normalized, port],
        )?;
        Ok(())
    }
}

impl HostKeyVerifier for KnownHostsRepository {
    fn verify(&self, host: &str, port: u16, key_type: &str, key_bytes: &[u8]) -> AppResult<()> {
        if key_bytes.is_empty() {
            return Err(AppError::custom(CustomErrorCode::SshHostKeyUnavailable));
        }
        let normalized = normalize_host(host);
        let fingerprint = compute_fingerprint(key_bytes);
        let public_key = encode_public_key(key_bytes);
        match self.find(&normalized, port)? {
            None => Err(AppError::custom(CustomErrorCode::SshHostKeyUnknown)
                .with_arg("host", normalized)
                .with_arg("port", port)
                .with_arg("keyType", key_type)
                .with_arg("fingerprint", fingerprint)
                .with_arg("publicKey", public_key)),
            Some(known) if known.public_key == public_key && known.key_type == key_type => Ok(()),
            Some(known) => Err(AppError::custom(CustomErrorCode::SshHostKeyChanged)
                .with_arg("host", normalized)
                .with_arg("port", port)
                .with_arg("keyType", key_type)
                .with_arg("fingerprint", fingerprint)
                .with_arg("publicKey", public_key)
                .with_arg("expectedFingerprint", known.fingerprint)
                .with_arg("expectedKeyType", known.key_type)),
        }
    }
}

#[cfg(test)]
struct AcceptAnyForTests;

#[cfg(test)]
impl HostKeyVerifier for AcceptAnyForTests {
    fn verify(&self, _host: &str, _port: u16, _key_type: &str, _key_bytes: &[u8]) -> AppResult<()> {
        Ok(())
    }
}

/// Test-only verifier for existing network/protocol tests that focus on SFTP or
/// rsync behavior rather than TOFU prompts. Never compiled into production.
#[cfg(test)]
pub(crate) fn accept_any_for_tests() -> std::sync::Arc<dyn HostKeyVerifier> {
    std::sync::Arc::new(AcceptAnyForTests)
}

#[cfg(test)]
#[path = "known_hosts_tests.rs"]
mod tests;
