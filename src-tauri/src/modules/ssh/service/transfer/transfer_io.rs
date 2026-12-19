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

/// Minimum prefix length to attempt remote SHA-256 verification before falling
/// back to streaming the entire prefix over SFTP.
const REMOTE_HASH_VERIFY_THRESHOLD: u64 = 1024 * 1024;

/// Try verifying the first `size` bytes via a remote read-only SHA-256 command on the
/// existing SSH session. Returns `Some(Ok(Complete))` when hashes match, `Some(Ok(Paused))`
/// or `Some(Err(...))` on local pause/cancel/IO error, and `None` whenever the remote
/// command is unavailable or does not match so the caller falls back to byte-by-byte SFTP
/// verification (preventing false `SftpSourceChanged` errors on exotic remote `head` tools).
fn try_verify_remote_prefix_sha256(
    local: &mut std::fs::File,
    session: &ssh2::Session,
    remote_path: &str,
    size: u64,
    transfer: Option<&super::types::TransferGuard>,
) -> Option<super::transfer_retry::AttemptResult<super::types::TransferIoOutcome>> {
    use super::path_utils::shell_quote;
    use super::transfer_retry::AttemptError;
    use super::types::TransferIoOutcome;
    use sha2::{Digest, Sha256};
    use std::io::{Read, Seek, SeekFrom};

    if size < REMOTE_HASH_VERIFY_THRESHOLD {
        return None;
    }
    let quoted = shell_quote(remote_path);
    let cmd = format!(
        "(head -c {size} -- {quoted} 2>/dev/null | sha256sum 2>/dev/null) || (head -c {size} -- {quoted} 2>/dev/null | shasum -a 256 2>/dev/null)"
    );
    let mut channel = session.channel_session().ok()?;
    channel.exec(&cmd).ok()?;
    let mut stdout = String::new();
    channel.read_to_string(&mut stdout).ok()?;
    let _ = channel.wait_close();
    let status = channel.exit_status().ok()?;
    if status != 0 {
        return None;
    }
    let remote_hex = stdout.split_whitespace().next()?.trim();
    if remote_hex.len() != 64 || !remote_hex.chars().all(|ch| ch.is_ascii_hexdigit()) {
        return None;
    }

    if let Err(err) = local.seek(SeekFrom::Start(0)) {
        return Some(Err(AttemptError::local(err)));
    }
    let mut hasher = Sha256::new();
    let mut buffer = vec![0u8; 256 * 1024];
    let mut remaining = size;
    while remaining > 0 {
        match transfer.map(|t| t.io_paused()).transpose() {
            Ok(Some(true)) => {
                if let Some(transfer) = transfer {
                    if let Err(err) = transfer.check() {
                        return Some(Err(AttemptError::local(err)));
                    }
                }
                return Some(Ok(TransferIoOutcome::Paused));
            }
            Err(err) => return Some(Err(AttemptError::local(err))),
            _ => {}
        }
        let count = remaining.min(buffer.len() as u64) as usize;
        if let Err(err) = local.read_exact(&mut buffer[..count]) {
            return Some(Err(AttemptError::local(err)));
        }
        hasher.update(&buffer[..count]);
        remaining -= count as u64;
    }
    let local_hex = crate::core::hex::encode_hex(&hasher.finalize());
    if local_hex.eq_ignore_ascii_case(remote_hex) {
        Some(Ok(TransferIoOutcome::Complete))
    } else {
        // Fall back to byte-by-byte verification to avoid false mismatches if the
        // remote `head` behaved unexpectedly; genuine mismatches fail on the first block.
        None
    }
}

/// Verify all received bytes before resuming either transfer direction.
/// Equal file lengths cannot detect a replaced source or temporary file.
pub(super) fn verify_remote_prefix(
    local: &mut std::fs::File,
    sftp: &super::logged_sftp::LoggedSftp,
    session: Option<&ssh2::Session>,
    path: &std::path::Path,
    size: u64,
    transfer: Option<&super::types::TransferGuard>,
) -> super::transfer_retry::AttemptResult<super::types::TransferIoOutcome> {
    if let (Some(session), Some(remote_str)) = (session, path.to_str()) {
        if let Some(outcome) =
            try_verify_remote_prefix_sha256(local, session, remote_str, size, transfer)
        {
            return outcome;
        }
    }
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
