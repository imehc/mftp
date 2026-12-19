use super::super::known_hosts::HostKeyVerifier;
use super::monitor::MonitorSample;
use super::shell_lifecycle::ShellHandle;
use super::transport::ManagedSession;
use crate::core::diagnostics::Diagnostics;
use crate::core::operations::Operations;
use crate::error::{AppError, AppResult, CustomErrorCode};
use parking_lot::{Condvar, Mutex};
use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;

#[derive(Clone, Copy, Debug, Eq, PartialEq, serde::Deserialize, specta::Type)]
#[serde(rename_all = "lowercase")]
pub enum DirectoryTransferMode {
    Archive,
    Direct,
}

impl DirectoryTransferMode {
    /// Missing values keep the historical archive default; unknown strings are
    /// rejected by deserialization instead of silently running archive.
    pub fn from_option(value: Option<Self>) -> Self {
        value.unwrap_or(Self::Archive)
    }
}

#[cfg(test)]
#[path = "types_tests.rs"]
mod tests;

/// How the backend should authenticate a session. Captured at connect time so
/// the shell and SFTP channels (separate TCP sessions) can each (re)connect.
#[derive(Clone)]
pub enum AuthMethod {
    Password(Option<String>),
    Key {
        private_key: String,
        passphrase: Option<String>,
    },
}

impl Drop for AuthMethod {
    fn drop(&mut self) {
        use zeroize::Zeroize;
        match self {
            Self::Password(password) => {
                if let Some(secret) = password {
                    secret.zeroize();
                }
            }
            Self::Key {
                private_key,
                passphrase,
            } => {
                private_key.zeroize();
                if let Some(secret) = passphrase {
                    secret.zeroize();
                }
            }
        }
    }
}

#[derive(Clone)]
pub struct AuthMaterial {
    pub host: String,
    pub port: u16,
    pub username: String,
    pub method: AuthMethod,
    pub identity_files: Vec<PathBuf>,
    pub host_key_verifier: Arc<dyn HostKeyVerifier>,
}

/// Jobs sent to a shell worker thread.
pub(super) enum ShellJob {
    Write(Vec<u8>),
    Resize(u32, u32),
    Close,
}

/// A cached SFTP connection: the initialized subsystem plus the session that
/// backs it (reused both for SFTP ops and for `exec` channels running remote
/// commands like `tar` / `unzip`).
pub(super) struct SftpConn {
    pub(super) sftp: super::logged_sftp::LoggedSftp,
    pub(super) session: ManagedSession,
}

pub(super) type CachedConn = Mutex<Option<Arc<Mutex<SftpConn>>>>;

#[derive(Default)]
pub(super) struct SftpSlot {
    // One initialization per slot; reset/disconnect detach it without waiting on IO.
    pub(super) connection: CachedConn,
    // Transfers hold their lock for a whole file; a separate connection keeps
    // browsing responsive meanwhile.
    pub(super) transfer: CachedConn,
}

pub(super) struct TransferFlag {
    pub(super) control: Mutex<TransferControlState>,
    pub(super) control_changed: Condvar,
    pub(super) refs: AtomicUsize,
    pub(super) connection: CachedConn,
    pub(super) events: Mutex<Option<(String, super::super::ports::EventSink)>>,
    pub(super) revision: std::sync::atomic::AtomicU64,
}

pub(super) struct TransferControlState {
    pub(super) cancelled: bool,
    pub(super) paused: bool,
    pub(super) pausable: bool,
    pub(super) pause_confirmed: bool,
    pub(super) requested_at: Option<std::time::Instant>,
    pub(super) failure: Option<AppError>,
}

#[derive(Debug, PartialEq, Eq)]
pub(super) enum TransferIoOutcome {
    Complete,
    Paused,
}

impl TransferFlag {
    pub(super) fn new(cancelled: bool, paused: bool) -> Self {
        Self {
            control: Mutex::new(TransferControlState {
                cancelled,
                paused,
                pausable: true,
                pause_confirmed: false,
                requested_at: None,
                failure: None,
            }),
            control_changed: Condvar::new(),
            refs: AtomicUsize::new(0),
            connection: Mutex::new(None),
            events: Mutex::new(None),
            revision: std::sync::atomic::AtomicU64::new(0),
        }
    }
}

pub(super) struct TransferGuard {
    pub(super) id: String,
    pub(super) flag: Arc<TransferFlag>,
    pub(super) transfers: Arc<Mutex<HashMap<String, Arc<TransferFlag>>>>,
}

impl TransferGuard {
    pub(super) fn check(&self) -> AppResult<()> {
        self.flag.check()
    }

    pub(super) fn enter_unpausable(&self) -> AppResult<()> {
        // Recheck under the same lock as the capability change: a concurrent
        // pause either reaches a safe point here or sees the new capability.
        let mut control = loop {
            self.check()?;
            let control = self.flag.control.lock();
            if !control.paused {
                break control;
            }
        };
        control.pausable = false;
        self.flag.control_changed.notify_all();
        drop(control);
        self.flag.publish();
        Ok(())
    }

    /// Used inside SFTP I/O loops that currently hold a shared connection
    /// lock. Returning a private pause signal lets the caller drop the handle
    /// before waiting, so browsing and other transfers stay responsive.
    pub(super) fn io_paused(&self) -> AppResult<bool> {
        let control = self.flag.control.lock();
        if let Some(error) = &control.failure {
            return Err(error.clone());
        }
        if control.cancelled {
            return Err(AppError::custom(CustomErrorCode::SftpTransferCancelled));
        }
        Ok(control.paused)
    }
}

impl Drop for TransferGuard {
    fn drop(&mut self) {
        if self.flag.refs.fetch_sub(1, Ordering::SeqCst) != 1 {
            return;
        }
        self.flag.control_changed.notify_all();
        let mut transfers = self.transfers.lock();
        if transfers
            .get(&self.id)
            .is_some_and(|current| Arc::ptr_eq(current, &self.flag))
        {
            transfers.remove(&self.id);
        }
    }
}

pub struct Manager {
    pub(super) diagnostics: Arc<Diagnostics>,
    pub(super) logs: Arc<super::diagnostics::ConnectionLogs>,
    pub(super) auth: Mutex<HashMap<String, Arc<AuthMaterial>>>,
    pub(super) shells: Arc<Mutex<HashMap<String, Arc<ShellHandle>>>>,
    pub(super) operations: Arc<Operations>,
    pub(super) workers: Arc<Operations>,
    /// Lazily-created SFTP connections (one per session). Cached so that the
    /// SFTP subsystem is initialized only once, not on every operation.
    pub(super) sftp: Mutex<HashMap<String, Arc<SftpSlot>>>,
    pub(super) transfers: Arc<Mutex<HashMap<String, Arc<TransferFlag>>>>,
    pub(super) local_temps: Mutex<HashSet<PathBuf>>,
    pub(super) local_temp_journal: PathBuf,
    /// Last monitor snapshot per session (see `monitor.rs`): lets a stats
    /// poll compute rates against the previous poll instead of sleeping
    /// between two snapshots inside every call. Cleared on disconnect.
    pub(super) monitor: Mutex<HashMap<String, MonitorSample>>,
    #[cfg(any(target_os = "macos", target_os = "linux"))]
    pub(super) rsync: super::rsync::RsyncState,
}

impl Drop for SftpConn {
    fn drop(&mut self) {
        self.session.transport().close();
    }
}
