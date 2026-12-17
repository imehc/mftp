use super::transfer_retry::{AttemptError, AttemptResult};
use super::types::{TransferGuard, TransferIoOutcome};
use crate::error::{AppError, AppResult, CustomErrorCode};
use std::io::{Read, Seek, SeekFrom, Write};
use std::time::{Duration, Instant};

const SFTP_WRITE_STALL_TIMEOUT: Duration = Duration::from_secs(5);
const SFTP_TRANSFER_KEEPALIVE: Duration = Duration::from_secs(5);
// libssh2 pipelines SFTP requests up to the buffer size, so throughput is
// roughly buffer / RTT; 256 KiB keeps high-latency links from stalling.
pub(super) const SFTP_TRANSFER_BUFFER_SIZE: usize = 256 * 1024;

#[derive(Debug)]
pub(super) enum SftpWriteOutcome {
    Complete { written: usize },
    Paused { written: usize },
    Failed { written: usize, error: AppError },
}

pub(super) fn verify_size(actual: u64, expected: Option<u64>, path: &str) -> AppResult<()> {
    if let Some(expected) = expected.filter(|expected| *expected != actual) {
        return Err(AppError::custom(CustomErrorCode::SftpSizeMismatch)
            .with_arg("actual", actual)
            .with_arg("expected", expected)
            .with_arg("path", path));
    }
    Ok(())
}

pub(super) fn seek_transfer(
    local: &mut impl Seek,
    remote: &mut impl Seek,
    offset: u64,
) -> AttemptResult<()> {
    local
        .seek(SeekFrom::Start(offset))
        .map_err(AttemptError::local)?;
    remote
        .seek(SeekFrom::Start(offset))
        .map_err(AttemptError::remote)?;
    Ok(())
}

// A short read is not EOF. Count only bytes successfully stored locally;
// partial local writes terminate the task and are never retried as SSH errors.
pub(super) fn copy_download(
    remote: &mut impl Read,
    local: &mut impl Write,
    transfer: Option<&TransferGuard>,
    mut progress: impl FnMut(usize),
    mut keepalive: impl FnMut(),
) -> AttemptResult<TransferIoOutcome> {
    let mut buffer = vec![0; SFTP_TRANSFER_BUFFER_SIZE];
    let mut last_keepalive = Instant::now();
    loop {
        if let Some(transfer) = transfer {
            if transfer.io_paused().map_err(AttemptError::local)? {
                local.flush().map_err(AttemptError::local)?;
                return Ok(TransferIoOutcome::Paused);
            }
        }
        let count = match remote.read(&mut buffer) {
            Err(error) if error.kind() == std::io::ErrorKind::Interrupted => continue,
            result => result.map_err(AttemptError::remote)?,
        };
        if count == 0 {
            local.flush().map_err(AttemptError::local)?;
            return Ok(TransferIoOutcome::Complete);
        }
        local
            .write_all(&buffer[..count])
            .map_err(AttemptError::local)?;
        progress(count);
        if last_keepalive.elapsed() >= SFTP_TRANSFER_KEEPALIVE {
            keepalive();
            last_keepalive = Instant::now();
        }
    }
}

pub(super) fn copy_upload(
    local: &mut impl Read,
    remote: &mut impl Write,
    transfer: Option<&TransferGuard>,
    mut progress: impl FnMut(usize),
    mut keepalive: impl FnMut(),
) -> AttemptResult<TransferIoOutcome> {
    let mut buffer = vec![0; SFTP_TRANSFER_BUFFER_SIZE];
    loop {
        if let Some(transfer) = transfer {
            if transfer.io_paused().map_err(AttemptError::local)? {
                remote.flush().map_err(AttemptError::remote)?;
                return Ok(TransferIoOutcome::Paused);
            }
        }
        let count = match local.read(&mut buffer) {
            Err(error) if error.kind() == std::io::ErrorKind::Interrupted => continue,
            result => result.map_err(AttemptError::local)?,
        };
        if count == 0 {
            remote.flush().map_err(AttemptError::remote)?;
            return Ok(TransferIoOutcome::Complete);
        }
        let outcome = write_sftp_buffer(remote, &buffer[..count], &mut keepalive, transfer);
        match outcome {
            SftpWriteOutcome::Complete { written } => progress(written),
            SftpWriteOutcome::Paused { written } => {
                progress(written);
                remote.flush().map_err(AttemptError::remote)?;
                return Ok(TransferIoOutcome::Paused);
            }
            SftpWriteOutcome::Failed { written, error } => {
                progress(written);
                return Err(AttemptError::remote(error));
            }
        }
    }
}

pub(super) fn write_sftp_buffer(
    remote: &mut impl Write,
    buffer: &[u8],
    keepalive: impl FnMut(),
    transfer: Option<&TransferGuard>,
) -> SftpWriteOutcome {
    write_buffer(
        remote,
        buffer,
        keepalive,
        transfer,
        SFTP_WRITE_STALL_TIMEOUT,
    )
}

fn write_buffer(
    remote: &mut impl Write,
    buffer: &[u8],
    mut keepalive: impl FnMut(),
    transfer: Option<&TransferGuard>,
    stall_timeout: Duration,
) -> SftpWriteOutcome {
    let mut written = 0;
    let mut submitted = false;
    let mut stalled_since = Instant::now();
    let mut last_keepalive = Instant::now();
    while written < buffer.len() {
        if let Some(transfer) = transfer {
            match transfer.io_paused() {
                Ok(true) if !submitted => return SftpWriteOutcome::Paused { written },
                Ok(_) => {}
                Err(error) => return SftpWriteOutcome::Failed { written, error },
            }
        }
        // libssh2 may queue the entire slice but acknowledge only a prefix.
        // Drain this batch before pausing so its buffer and remote offset stay
        // valid. Cancellation and the control watchdog still interrupt it.
        submitted = true;
        match remote.write(&buffer[written..]) {
            Ok(0) => {
                if stalled_since.elapsed() >= stall_timeout {
                    return SftpWriteOutcome::Failed {
                        written,
                        error: AppError::custom(CustomErrorCode::SftpWriteStalled),
                    };
                }
                if last_keepalive.elapsed() >= SFTP_TRANSFER_KEEPALIVE {
                    keepalive();
                    last_keepalive = Instant::now();
                }
                std::thread::sleep(Duration::from_millis(20));
            }
            Ok(count) => {
                written += count;
                stalled_since = Instant::now();
            }
            Err(error) if error.kind() == std::io::ErrorKind::Interrupted => {}
            Err(error) => {
                return SftpWriteOutcome::Failed {
                    written,
                    error: error.into(),
                }
            }
        }
    }
    SftpWriteOutcome::Complete { written }
}

/// Verify all received bytes before resuming either transfer direction.
/// Equal file lengths cannot detect a replaced source or temporary file.
pub(super) fn verify_remote_prefix(
    local: &mut std::fs::File,
    sftp: &super::logged_sftp::LoggedSftp,
    path: &std::path::Path,
    size: u64,
    transfer: Option<&super::types::TransferGuard>,
) -> super::transfer_retry::AttemptResult<super::types::TransferIoOutcome> {
    use super::transfer_retry::AttemptError;
    use super::types::TransferIoOutcome;
    use std::io::{Read, Seek, SeekFrom};
    local
        .seek(SeekFrom::Start(0))
        .map_err(AttemptError::local)?;
    let mut remote = sftp.open(path).map_err(AttemptError::remote)?;
    let mut local_buffer = vec![0; 256 * 1024];
    let mut remote_buffer = vec![0; 256 * 1024];
    let mut remaining = size;
    while remaining > 0 {
        if transfer
            .map(|t| t.io_paused())
            .transpose()
            .map_err(AttemptError::local)?
            .unwrap_or(false)
        {
            // Read-only handles need not drain pending read-ahead before a
            // safe pause. Resume or cancellation releases this worker wait.
            if let Some(transfer) = transfer {
                transfer.check().map_err(AttemptError::local)?;
            }
            remote.close().map_err(AttemptError::remote)?;
            return Ok(TransferIoOutcome::Paused);
        }
        let count = remaining.min(local_buffer.len() as u64) as usize;
        local
            .read_exact(&mut local_buffer[..count])
            .map_err(AttemptError::local)?;
        remote
            .read_exact(&mut remote_buffer[..count])
            .map_err(AttemptError::remote)?;
        if local_buffer[..count] != remote_buffer[..count] {
            return Err(AttemptError::local(AppError::custom(
                CustomErrorCode::SftpSourceChanged,
            )));
        }
        remaining -= count as u64;
    }
    remote.close().map_err(AttemptError::remote)?;
    Ok(TransferIoOutcome::Complete)
}

#[cfg(test)]
#[path = "transfer_io_tests.rs"]
mod tests;
