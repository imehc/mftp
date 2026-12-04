use super::errors::stale_app_error;
use super::types::{TransferGuard, TransferIoOutcome};
use crate::error::{AppError, AppResult};

// Origin is an internal retry decision, never a second wire error protocol.
// A local disk timeout must not invalidate SSH or replay a remote write.
#[derive(Debug)]
pub(super) enum AttemptError {
    Remote(AppError),
    Local(AppError),
}

impl AttemptError {
    pub(super) fn remote(error: impl Into<AppError>) -> Self {
        Self::Remote(error.into())
    }

    pub(super) fn local(error: impl Into<AppError>) -> Self {
        Self::Local(error.into())
    }

    pub(super) fn reconnect(&self) -> bool {
        matches!(self, Self::Remote(error) if stale_app_error(error))
    }

    pub(super) fn into_error(self) -> AppError {
        match self {
            Self::Remote(error) | Self::Local(error) => error,
        }
    }
}

pub(super) type AttemptResult<T> = Result<T, AttemptError>;

pub(super) fn run_transfer<C>(
    transfer: Option<&TransferGuard>,
    mut connect: impl FnMut() -> AppResult<C>,
    mut attempt: impl FnMut(&C) -> AttemptResult<TransferIoOutcome>,
    mut invalidate: impl FnMut(&C),
) -> AppResult<()> {
    loop {
        if let Some(transfer) = transfer {
            transfer.check()?;
        }
        let connection = connect()?;
        let result = attempt(&connection);
        if result.as_ref().is_err_and(AttemptError::reconnect) {
            invalidate(&connection);
        }
        // Pause resumes the same user-authorized task. Network failures require
        // an explicit retry; authentication and remote writes are never replayed.
        match result {
            Ok(TransferIoOutcome::Complete) => {
                if let Some(transfer) = transfer {
                    transfer.check()?;
                }
                return Ok(());
            }
            Ok(TransferIoOutcome::Paused) => {}
            Err(error) => return Err(error.into_error()),
        }
    }
}

#[cfg(test)]
#[path = "transfer_retry_tests.rs"]
mod tests;
