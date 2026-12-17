use super::operation_control::{CONTROL_TIMEOUT, POLL};
use super::types::{Manager, TransferFlag, TransferGuard};
use crate::core::diagnostics::context;
use crate::error::{AppError, AppResult, CustomErrorCode};
use serde_json::json;
use std::sync::atomic::Ordering;
use std::sync::Arc;
use std::time::Instant;

impl Manager {
    pub fn cancel_all_transfers(&self) {
        let flags: Vec<Arc<TransferFlag>> = self.transfers.lock().values().cloned().collect();
        for flag in flags {
            let mut control = flag.control.lock();
            if !control.cancelled {
                control.requested_at = Some(Instant::now());
            }
            control.cancelled = true;
            control.paused = false;
            flag.control_changed.notify_all();
            drop(control);
            flag.publish();
        }
    }

    pub fn cancel_transfer(&self, transfer_id: &str) {
        let flag = self
            .transfers
            .lock()
            .entry(transfer_id.to_string())
            .or_insert_with(|| Arc::new(TransferFlag::new(true, false)))
            .clone();
        let mut control = flag.control.lock();
        if !control.cancelled {
            control.requested_at = Some(Instant::now());
        }
        control.cancelled = true;
        control.paused = false;
        flag.control_changed.notify_all();
        drop(control);
        flag.publish();
        context::event(&json!({"event":"cancelRequested","transferId":transfer_id}));
    }

    pub fn pause_transfer(&self, transfer_id: &str) -> AppResult<()> {
        let flag = self.transfers.lock().get(transfer_id).cloned();
        let Some(flag) = flag else {
            return Err(AppError::custom(CustomErrorCode::SftpTransferNotFound));
        };
        let mut control = flag.control.lock();
        if !control.pausable {
            return Err(AppError::custom(CustomErrorCode::SftpTransferNotPausable));
        }
        if let Some(error) = &control.failure {
            return Err(error.clone());
        }
        if control.cancelled {
            return Err(AppError::custom(CustomErrorCode::SftpTransferCancelled));
        }
        control.paused = true;
        control.requested_at.get_or_insert_with(Instant::now);
        context::event(&json!({"event":"pauseRequested","transferId":transfer_id}));
        Ok(())
    }

    pub fn resume_transfer(&self, transfer_id: &str) -> AppResult<()> {
        let flag = self.transfers.lock().get(transfer_id).cloned();
        let Some(flag) = flag else {
            return Err(AppError::custom(CustomErrorCode::SftpTransferNotFound));
        };
        let mut control = flag.control.lock();
        if let Some(error) = &control.failure {
            return Err(error.clone());
        }
        if control.cancelled {
            return Err(AppError::custom(CustomErrorCode::SftpTransferCancelled));
        }
        control.paused = false;
        control.pause_confirmed = false;
        control.requested_at = None;
        flag.control_changed.notify_all();
        drop(control);
        flag.publish();
        context::event(&json!({"event":"resumeRequested","transferId":transfer_id}));
        Ok(())
    }

    pub fn pause_transfer_confirmed(&self, transfer_id: &str) -> AppResult<()> {
        self.pause_transfer(transfer_id)?;
        let flag = self
            .transfers
            .lock()
            .get(transfer_id)
            .cloned()
            .ok_or_else(|| AppError::custom(CustomErrorCode::SftpTransferNotFound))?;
        let deadline = Instant::now() + CONTROL_TIMEOUT;
        let mut control = flag.control.lock();
        loop {
            if let Some(error) = &control.failure {
                return Err(error.clone());
            }
            if control.cancelled {
                return Err(AppError::custom(CustomErrorCode::SftpTransferCancelled));
            }
            if control.pause_confirmed {
                return Ok(());
            }
            if flag.refs.load(Ordering::SeqCst) == 0 {
                return Err(AppError::custom(CustomErrorCode::SftpTransferNotFound));
            }
            if Instant::now() >= deadline {
                let error = AppError::custom(CustomErrorCode::SftpPauseTimedOut);
                control.failure = Some(error.clone());
                flag.control_changed.notify_all();
                drop(control);
                flag.publish();
                return Err(error);
            }
            flag.control_changed.wait_for(&mut control, POLL);
        }
    }

    pub fn transfer_states(&self, ids: &[String]) -> Vec<crate::models::TransferControlSnapshot> {
        let flags: Vec<_> = {
            let transfers = self.transfers.lock();
            ids.iter()
                .take(256)
                .filter_map(|id| transfers.get(id).map(|flag| (id.clone(), flag.clone())))
                .collect()
        };
        flags
            .into_iter()
            .map(|(id, flag)| flag.snapshot(&id))
            .collect()
    }

    pub(super) fn transfer_guard(&self, transfer_id: Option<&str>) -> Option<TransferGuard> {
        // Transfers without a public progress ID still participate in shutdown.
        let id = transfer_id
            .map(str::to_string)
            .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
        let mut transfers = self.transfers.lock();
        let flag = transfers
            .entry(id.clone())
            .or_insert_with(|| Arc::new(TransferFlag::new(self.operations.is_closed(), false)))
            .clone();
        flag.refs.fetch_add(1, Ordering::SeqCst);
        Some(TransferGuard {
            id,
            flag,
            transfers: self.transfers.clone(),
        })
    }
}

#[cfg(test)]
#[path = "transfer_control_tests.rs"]
mod tests;
