use super::super::ports::{emit_progress, EventSink};
use super::auth::SSH_OPERATION_TIMEOUT_MS;
use super::transfer_io::{copy_download, seek_transfer, verify_remote_prefix, verify_size};
use super::transfer_models::TransferProgressContext;
use super::transfer_retry::{run_transfer, AttemptError};
use super::types::{DirectoryTransferMode, Manager, TransferGuard, TransferIoOutcome};
use crate::error::AppResult;
use std::cell::Cell;
use std::fs::OpenOptions;
use std::path::Path;
use std::time::{Duration, Instant};

impl Manager {
    pub(super) fn download_remote_file_to_local(
        &self,
        session_id: &str,
        remote: &str,
        local: &Path,
        expected_size: Option<u64>,
        progress: TransferProgressContext<'_>,
        transfer: Option<&TransferGuard>,
    ) -> AppResult<()> {
        let TransferProgressContext {
            events,
            transfer_id,
            phase,
            completed_before,
            total,
        } = progress;
        // Preserve the acknowledged prefix for resume; trim any stale tail below.
        let mut local_file = OpenOptions::new()
            .create(true)
            .truncate(false)
            .read(true)
            .write(true)
            .open(local)?;
        let initial_size = local_file.metadata()?.len();
        let transferred =
            Cell::new(expected_size.map_or(initial_size, |size| initial_size.min(size)));
        let expected = Cell::new(expected_size);
        let resume_channel = Cell::new(false);
        let mut last_emit = Instant::now();
        run_transfer(
            transfer,
            || self.transfer_conn(session_id),
            |connection| {
                let mut conn = super::operation_control::lock_connection(connection)
                    .map_err(AttemptError::remote)?;
                // Cached exec channels may have disabled the timeout. Restore
                // the normal bound before transfer IO so reads cannot hang forever.
                conn.session.set_timeout(SSH_OPERATION_TIMEOUT_MS);
                if resume_channel.replace(false) {
                    conn.renew_sftp().map_err(AttemptError::remote)?;
                }
                let mut remote_file = conn
                    .sftp
                    .open(Path::new(remote))
                    .map_err(AttemptError::remote)?;
                if let Some(size) = remote_file.stat().map_err(AttemptError::remote)?.size {
                    verify_size(size, expected.get(), remote).map_err(AttemptError::local)?;
                    expected.set(Some(size));
                }
                // Never combine a previously received prefix with a changed
                // remote source, or silently accept a modified local temporary.
                verify_size(
                    local_file.metadata().map_err(AttemptError::local)?.len(),
                    Some(transferred.get()),
                    &local.to_string_lossy(),
                )
                .map_err(AttemptError::local)?;
                if transferred.get() > 0
                    && verify_remote_prefix(
                        &mut local_file,
                        &conn.sftp,
                        Some(&conn.session),
                        Path::new(remote),
                        transferred.get(),
                        transfer,
                    )? == TransferIoOutcome::Paused
                {
                    remote_file.close().map_err(AttemptError::remote)?;
                    resume_channel.set(true);
                    return Ok(TransferIoOutcome::Paused);
                }
                // Discard an old tail before resuming. Offset advances only
                // after a whole local write; local failures terminate the task.
                local_file
                    .set_len(transferred.get())
                    .map_err(AttemptError::local)?;
                seek_transfer(&mut local_file, &mut remote_file, transferred.get())?;
                emit_progress(
                    events,
                    transfer_id,
                    phase,
                    completed_before + transferred.get(),
                    total.or(expected.get()),
                );
                let outcome = copy_download(
                    &mut remote_file,
                    &mut local_file,
                    transfer,
                    |count| {
                        transferred.set(transferred.get() + count as u64);
                        if last_emit.elapsed() >= Duration::from_millis(120) {
                            emit_progress(
                                events,
                                transfer_id,
                                phase,
                                completed_before + transferred.get(),
                                total.or(expected.get()),
                            );
                            last_emit = Instant::now();
                        }
                    },
                    || {
                        let _ = conn.session.keepalive_send();
                    },
                )?;
                if outcome == TransferIoOutcome::Paused {
                    emit_progress(
                        events,
                        transfer_id,
                        phase,
                        completed_before + transferred.get(),
                        total.or(expected.get()),
                    );
                    // A read handle can safely stay open while local writes
                    // are stopped. Closing first drains libssh2's read-ahead
                    // replies and can exceed the control deadline on slow links.
                    // This connection belongs to this task, not file browsing.
                    if let Some(transfer) = transfer {
                        transfer.check().map_err(AttemptError::local)?;
                    }
                }
                remote_file.close().map_err(AttemptError::remote)?;
                resume_channel.set(outcome == TransferIoOutcome::Paused);
                Ok(outcome)
            },
            |conn| self.remove_sftp_conn_if_current(session_id, conn),
        )?;
        verify_size(
            local_file.metadata()?.len(),
            expected.get(),
            &local.to_string_lossy(),
        )?;
        emit_progress(
            events,
            transfer_id,
            phase,
            completed_before + transferred.get(),
            total.or(expected.get()),
        );
        Ok(())
    }

    pub(crate) fn sftp_download_dir(
        &self,
        session_id: &str,
        remote_dir: &str,
        local_dir: &str,
        transfer_mode: DirectoryTransferMode,
        events: Option<&EventSink>,
        transfer_id: Option<&str>,
    ) -> AppResult<()> {
        match transfer_mode {
            DirectoryTransferMode::Archive => self.sftp_download_dir_archive(
                session_id,
                remote_dir,
                local_dir,
                events,
                transfer_id,
            ),
            DirectoryTransferMode::Direct => self.sftp_download_dir_direct(
                session_id,
                remote_dir,
                local_dir,
                events,
                transfer_id,
            ),
        }
    }
}
