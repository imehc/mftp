use super::types::{TransferFlag, TransferGuard};
use crate::error::{AppError, AppResult, CustomErrorCode};
use parking_lot::Mutex;
use std::cell::RefCell;
use std::marker::PhantomData;
use std::rc::Rc;
use std::sync::Arc;
use std::time::{Duration, Instant};

pub(super) const CONTROL_TIMEOUT: Duration = Duration::from_secs(5);
pub(super) const NETWORK_TIMEOUT: Duration = Duration::from_secs(30);
pub(super) const POLL: Duration = Duration::from_millis(25);

thread_local! {
    // All SSH domain operations are synchronous on their blocking worker.
    // Like diagnostics::context, this scope never crosses an async suspension.
    static CURRENT: RefCell<Option<Arc<TransferFlag>>> = const { RefCell::new(None) };
}

pub(super) struct Scope {
    previous: Option<Arc<TransferFlag>>,
    _thread: PhantomData<Rc<()>>,
}

impl Scope {
    pub(super) fn enter(flag: Arc<TransferFlag>) -> Self {
        Self {
            previous: CURRENT.with(|current| current.replace(Some(flag))),
            _thread: PhantomData,
        }
    }
}

impl Drop for Scope {
    fn drop(&mut self) {
        CURRENT.with(|current| current.replace(self.previous.take()));
    }
}

pub(super) fn current() -> Option<Arc<TransferFlag>> {
    CURRENT.with(|current| current.borrow().clone())
}

pub(super) fn checkpoint() -> AppResult<()> {
    if let Some(flag) = current() {
        flag.check()?;
    }
    Ok(())
}

pub(super) struct PauseBlock {
    flag: Arc<TransferFlag>,
    previous: bool,
}

impl Drop for PauseBlock {
    fn drop(&mut self) {
        self.flag.control.lock().pausable = self.previous;
        self.flag.publish();
    }
}

/// A commit cannot acknowledge pause halfway through a remote mutation.
/// Restore the previous capability so the next directory entry can pause.
pub(super) fn block_pause() -> AppResult<Option<PauseBlock>> {
    let Some(flag) = current() else {
        return Ok(None);
    };
    let previous = loop {
        flag.check()?;
        let mut control = flag.control.lock();
        if !control.paused {
            break std::mem::replace(&mut control.pausable, false);
        }
    };
    flag.publish();
    Ok(Some(PauseBlock { flag, previous }))
}

impl TransferFlag {
    pub(super) fn error(&self) -> Option<AppError> {
        let control = self.control.lock();
        control.failure.clone().or_else(|| {
            control
                .cancelled
                .then(|| AppError::custom(CustomErrorCode::SftpTransferCancelled))
        })
    }

    pub(super) fn check(&self) -> AppResult<()> {
        let mut control = self.control.lock();
        while control.paused && !control.cancelled && control.failure.is_none() {
            control.pause_confirmed = true;
            self.control_changed.notify_all();
            drop(control);
            self.publish();
            control = self.control.lock();
            if control.paused && !control.cancelled && control.failure.is_none() {
                self.control_changed.wait(&mut control);
            }
        }
        control.pause_confirmed = false;
        if let Some(error) = &control.failure {
            return Err(error.clone());
        }
        if control.cancelled {
            return Err(AppError::custom(CustomErrorCode::SftpTransferCancelled));
        }
        Ok(())
    }

    pub(super) fn control_deadline_error(&self, now: Instant) -> Option<AppError> {
        let mut control = self.control.lock();
        if control.failure.is_none()
            && control
                .requested_at
                .is_some_and(|at| now.duration_since(at) >= CONTROL_TIMEOUT)
            && (control.cancelled || (control.paused && !control.pause_confirmed))
        {
            control.failure = Some(AppError::custom(if control.cancelled {
                CustomErrorCode::SftpCancelTimedOut
            } else {
                CustomErrorCode::SftpPauseTimedOut
            }));
            self.control_changed.notify_all();
        }
        control.failure.clone()
    }
}

impl TransferGuard {
    pub(super) fn run<T>(&self, operation: impl FnOnce() -> AppResult<T>) -> AppResult<T> {
        let _scope = Scope::enter(self.flag.clone());
        // Local scans/filesystem calls also need a control deadline, even before
        // a network connection exists. A timeout never releases the worker lease.
        let monitor = super::transport::Watchdog::new()?;
        monitor.transport.idle();
        let result = operation();
        // Drop task-owned protocol resources while their watchdog is alive,
        // before the original command can resolve and enable a new attempt.
        let connection = self.flag.connection.lock().take();
        drop(connection);
        drop(monitor);
        crate::core::diagnostics::context::event(
            &serde_json::json!({"event":"transferWorkerExited","transferId":self.id}),
        );
        match result {
            Ok(value) => Ok(value),
            Err(error) if error.code == CustomErrorCode::SftpCommitUnconfirmed.as_str() => {
                Err(error)
            }
            Err(error) => Err(self.flag.error().unwrap_or(error)),
        }
    }
}

pub(super) fn lock_connection<T>(lock: &Mutex<T>) -> AppResult<parking_lot::MutexGuard<'_, T>> {
    let deadline = Instant::now() + NETWORK_TIMEOUT;
    loop {
        checkpoint()?;
        if let Some(guard) = lock.try_lock_for(POLL) {
            return Ok(guard);
        }
        if Instant::now() >= deadline {
            return Err(AppError::external(
                "ssh:timed_out",
                "Waiting for SSH connection timed out",
            ));
        }
    }
}

pub(super) fn run<T>(
    transfer: Option<&TransferGuard>,
    operation: impl FnOnce() -> AppResult<T>,
) -> AppResult<T> {
    match transfer {
        Some(transfer) => transfer.run(operation),
        None => operation(),
    }
}

impl TransferFlag {
    pub(super) fn snapshot(&self, id: &str) -> crate::models::TransferControlSnapshot {
        let control = self.control.lock();
        crate::models::TransferControlSnapshot {
            id: id.to_owned(),
            paused: control.pause_confirmed,
            pausable: control.pausable,
            cancelling: control.cancelled,
            error: control.failure.clone(),
            revision: self
                .revision
                .fetch_add(1, std::sync::atomic::Ordering::SeqCst),
        }
    }

    pub(super) fn publish(&self) {
        let sink = self.events.lock().clone();
        if let Some((id, events)) = sink {
            let snapshot = self.snapshot(&id);
            events(super::super::ports::SshEvent::Control(snapshot));
        }
    }
}

impl TransferGuard {
    pub(super) fn attach(&self, events: Option<&super::super::ports::EventSink>) {
        *self.flag.events.lock() = events.map(|events| (self.id.clone(), events.clone()));
        self.flag.publish();
    }
}
