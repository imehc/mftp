use super::auth::connect;
use super::operation_control::{checkpoint, current, lock_connection};
use super::types::{AuthMaterial, CachedConn, Manager, SftpConn, SftpSlot};
use crate::error::{AppError, AppResult, CustomErrorCode};
use parking_lot::Mutex;
use std::sync::Arc;

impl SftpConn {
    pub(super) fn renew_sftp(&mut self) -> AppResult<()> {
        // libssh2 can retain a pending read-ahead packet timer even after CLOSE.
        // A new subsystem discards that timer after a long user pause while
        // retaining the authenticated SSH transport. All file handles are closed.
        self.sftp.shutdown()?;
        let transport = self.session.transport();
        let _deadline = transport.io();
        let sftp = super::diagnostics::call(
            "ssh.sftp",
            serde_json::json!({"reason":"resume"}),
            || self.session.sftp(),
            super::diagnostics::unit,
        )?;
        transport.check()?;
        self.sftp = super::logged_sftp::LoggedSftp::new(sftp, transport);
        Ok(())
    }
}

impl Manager {
    pub(super) fn sftp_conn(&self, session_id: &str) -> AppResult<Arc<Mutex<SftpConn>>> {
        self.slot_conn(session_id, |slot| &slot.connection)
    }

    /// File transfers use their own connection so browsing is not blocked
    /// behind a long upload or download.
    pub(super) fn transfer_conn(&self, session_id: &str) -> AppResult<Arc<Mutex<SftpConn>>> {
        self.slot_conn(session_id, |slot| &slot.transfer)
    }

    fn slot_conn(
        &self,
        session_id: &str,
        select: fn(&SftpSlot) -> &CachedConn,
    ) -> AppResult<Arc<Mutex<SftpConn>>> {
        checkpoint()?;
        if let Some(flag) = current() {
            let mut cached = lock_connection(&flag.connection)?;
            if let Some(connection) = cached.as_ref() {
                return Ok(connection.clone());
            }
            let material = self.material(session_id)?;
            let connection = Arc::new(Mutex::new(Self::open_sftp(&material)?));
            self.ensure_material(&self.auth.lock(), session_id, &material)?;
            *cached = Some(connection.clone());
            return Ok(connection);
        }
        let material = self.material(session_id)?;
        let slot = {
            let auth = self.auth.lock();
            self.ensure_material(&auth, session_id, &material)?;
            self.sftp
                .lock()
                .entry(session_id.to_string())
                .or_default()
                .clone()
        };
        // Serialize initialization only within this session. Disconnect/reset
        // detach the slot without waiting on a network call or connection lock.
        let mut cached = lock_connection(select(&slot))?;
        self.with_current_slot(session_id, &material, &slot, || ())?;
        if let Some(connection) = cached.as_ref() {
            return Ok(connection.clone());
        }
        let connection = Arc::new(Mutex::new(Self::open_sftp(&material)?));
        self.with_current_slot(session_id, &material, &slot, || {
            *cached = Some(connection.clone());
        })?;
        Ok(connection)
    }

    fn open_sftp(material: &AuthMaterial) -> AppResult<SftpConn> {
        let session = connect(material)?;
        let transport = session.transport();
        let sftp = {
            let _deadline = transport.setup();
            let result = super::diagnostics::call(
                "ssh.sftp",
                serde_json::json!({}),
                || session.sftp(),
                super::diagnostics::unit,
            );
            transport.check()?;
            result?
        };
        Ok(SftpConn {
            sftp: super::logged_sftp::LoggedSftp::new(sftp, transport),
            session,
        })
    }

    fn with_current_slot<T>(
        &self,
        session_id: &str,
        material: &Arc<AuthMaterial>,
        slot: &Arc<SftpSlot>,
        publish: impl FnOnce() -> T,
    ) -> AppResult<T> {
        // Never acquire the slot/connection lock under auth or the cache map.
        // Holding these short locks through publication makes reset atomic.
        let auth = self.auth.lock();
        self.ensure_material(&auth, session_id, material)?;
        let slots = self.sftp.lock();
        if !slots
            .get(session_id)
            .is_some_and(|current| Arc::ptr_eq(current, slot))
        {
            return Err(AppError::custom(CustomErrorCode::SshSessionNotFound)
                .with_arg("sessionId", session_id));
        }
        Ok(publish())
    }

    pub(super) fn remove_sftp_conn_if_current(
        &self,
        session_id: &str,
        conn: &Arc<Mutex<SftpConn>>,
    ) {
        if let Some(flag) = current() {
            let removed = {
                let mut cached = flag.connection.lock();
                if cached
                    .as_ref()
                    .is_some_and(|current| Arc::ptr_eq(current, conn))
                {
                    cached.take()
                } else {
                    None
                }
            };
            drop(removed);
            return;
        }
        let slot = self.sftp.lock().get(session_id).cloned();
        if let Some(slot) = slot {
            for entry in [&slot.connection, &slot.transfer] {
                let mut cached = entry.lock();
                if cached
                    .as_ref()
                    .is_some_and(|current| Arc::ptr_eq(current, conn))
                {
                    *cached = None;
                }
            }
        }
    }

    pub fn reset_sftp_conn(&self, session_id: &str) {
        let removed = self.sftp.lock().remove(session_id);
        drop(removed);
    }
}

#[cfg(test)]
#[path = "sftp_connection_tests.rs"]
mod tests;
