use super::super::ports::{emit_progress, emit_scan_progress, EventSink};
use super::archive::pack_clean_tar_gz;
use super::auth::SSH_OPERATION_TIMEOUT_MS;
use super::errors::stale_app_error;
use super::path_utils::{join_remote, remote_parent_of, remote_temp_sibling, shell_quote, uuid_v4};
use super::remote_ops::remote_file_size;
use super::transfer_io::{copy_upload, seek_transfer, verify_size};
use super::transfer_models::{build_upload_plan, TransferProgressContext, UploadEntryKind};
use super::transfer_retry::{run_transfer, AttemptError};
use super::types::{DirectoryTransferMode, Manager, TransferGuard, TransferIoOutcome};
use crate::error::{AppError, AppResult, CustomErrorCode};
use ssh2::{OpenFlags, OpenType};
use std::cell::Cell;
use std::path::Path;
use std::time::{Duration, Instant};

pub(crate) struct UploadDirectoryTarget<'a> {
    pub(crate) parent: &'a str,
    pub(crate) name: &'a str,
}

impl Manager {
    pub(super) fn upload_local_file_to_remote(
        &self,
        session_id: &str,
        local: &Path,
        remote: &str,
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
        let mut local_file = std::fs::File::open(local)?;
        let source = super::upload_source::UploadSource::capture(local, &local_file)?;
        let file_size = local_file.metadata()?.len();
        let transferred = Cell::new(0);
        let resume_channel = Cell::new(false);
        let mut last_emit = Instant::now();
        run_transfer(
            transfer,
            || self.transfer_conn(session_id),
            |connection| {
                source
                    .verify(local, &local_file)
                    .map_err(AttemptError::local)?;
                let mut conn = super::operation_control::lock_connection(connection)
                    .map_err(AttemptError::remote)?;
                // Cached exec channels may have disabled the timeout. Restore
                // the normal bound before transfer IO so reads cannot hang forever.
                conn.session.set_timeout(SSH_OPERATION_TIMEOUT_MS);
                if resume_channel.replace(false) {
                    conn.renew_sftp().map_err(AttemptError::remote)?;
                }
                // A failed write may have reached the server. Resume from its
                // acknowledged file size, never from our attempted byte count.
                let size = remote_file_size(conn.sftp.stat(Path::new(remote)))
                    .map_err(AttemptError::remote)?
                    .ok_or_else(|| {
                        AttemptError::local(AppError::custom(
                            CustomErrorCode::SftpRemoteFileMissing,
                        ))
                    })?;
                verify_size(size, Some(transferred.get()), remote).map_err(AttemptError::local)?;
                if size > 0
                    && super::transfer_io::verify_remote_prefix(
                        &mut local_file,
                        &conn.sftp,
                        Some(&conn.session),
                        Path::new(remote),
                        size,
                        transfer,
                    )? == TransferIoOutcome::Paused
                {
                    resume_channel.set(true);
                    return Ok(TransferIoOutcome::Paused);
                }
                if size > file_size {
                    verify_size(size, Some(file_size), remote).map_err(AttemptError::local)?;
                }
                transferred.set(size);
                let mut remote_file = if size == 0 {
                    conn.sftp
                        .create(Path::new(remote))
                        .map_err(AttemptError::remote)?
                } else {
                    conn.sftp
                        .open_mode(Path::new(remote), OpenFlags::WRITE, 0o644, OpenType::File)
                        .map_err(AttemptError::remote)?
                };
                seek_transfer(&mut local_file, &mut remote_file, size)?;
                emit_progress(events, transfer_id, phase, completed_before + size, total);
                let outcome = copy_upload(
                    &mut local_file,
                    &mut remote_file,
                    transfer,
                    |count| {
                        transferred.set(transferred.get() + count as u64);
                        if last_emit.elapsed() >= Duration::from_millis(120) {
                            emit_progress(
                                events,
                                transfer_id,
                                phase,
                                completed_before + transferred.get(),
                                total,
                            );
                            last_emit = Instant::now();
                        }
                    },
                    || {
                        let _ = conn.session.keepalive_send();
                    },
                )?;
                remote_file.close().map_err(AttemptError::remote)?;
                source
                    .verify(local, &local_file)
                    .map_err(AttemptError::local)?;
                if outcome == TransferIoOutcome::Paused {
                    resume_channel.set(true);
                    emit_progress(
                        events,
                        transfer_id,
                        phase,
                        completed_before + transferred.get(),
                        total,
                    );
                }
                if outcome == TransferIoOutcome::Complete {
                    let actual = remote_file_size(conn.sftp.stat(Path::new(remote)))
                        .map_err(AttemptError::remote)?
                        .ok_or_else(|| {
                            AttemptError::local(
                                AppError::custom(CustomErrorCode::SftpRemoteFileMissing)
                                    .with_arg("path", remote),
                            )
                        })?;
                    verify_size(actual, Some(file_size), remote).map_err(AttemptError::local)?;
                }
                Ok(outcome)
            },
            |conn| self.remove_sftp_conn_if_current(session_id, conn),
        )?;
        emit_progress(
            events,
            transfer_id,
            phase,
            completed_before + file_size,
            total,
        );
        Ok(())
    }

    pub(crate) fn sftp_upload_dir(
        &self,
        session_id: &str,
        local_dir: &str,
        target: UploadDirectoryTarget<'_>,
        transfer_mode: DirectoryTransferMode,
        events: Option<&EventSink>,
        transfer_id: Option<&str>,
    ) -> AppResult<()> {
        let UploadDirectoryTarget {
            parent: remote_parent,
            name: remote_name,
        } = target;
        match transfer_mode {
            DirectoryTransferMode::Archive => self.sftp_upload_dir_archive(
                session_id,
                local_dir,
                remote_parent,
                remote_name,
                events,
                transfer_id,
            ),
            DirectoryTransferMode::Direct => self.sftp_upload_dir_direct(
                session_id,
                local_dir,
                remote_parent,
                remote_name,
                events,
                transfer_id,
            ),
        }
    }

    fn sftp_upload_dir_archive(
        &self,
        session_id: &str,
        local_dir: &str,
        remote_parent: &str,
        remote_name: &str,
        events: Option<&EventSink>,
        transfer_id: Option<&str>,
    ) -> AppResult<()> {
        let transfer = self.transfer_guard(transfer_id);
        if let Some(transfer) = &transfer {
            transfer.attach(events);
        }
        super::operation_control::run(transfer.as_ref(), || {
            emit_progress(events, transfer_id, "压缩中", 0, None);
            if let Some(transfer) = &transfer {
                transfer.check()?;
            }

            let local_archive = std::env::temp_dir().join(format!("mftp-up-{}.tar.gz", uuid_v4()));
            let _temp_cleanup = self.track_local_temp(local_archive.clone())?;
            pack_clean_tar_gz(
                local_dir,
                remote_name,
                &local_archive,
                events,
                transfer_id,
                transfer.as_ref(),
            )?;
            if let Some(transfer) = &transfer {
                transfer.check()?
            }

            let archive_size = std::fs::metadata(&local_archive)?.len();
            let remote_archive =
                join_remote(remote_parent, &format!(".mftp-up-{}.tar.gz", uuid_v4()));
            let _remote_archive = self.create_remote_temp_file(session_id, &remote_archive)?;
            self.upload_local_file_to_remote(
                session_id,
                &local_archive,
                &remote_archive,
                TransferProgressContext {
                    events,
                    transfer_id,
                    phase: "上传压缩包中",
                    completed_before: 0,
                    total: Some(archive_size),
                },
                transfer.as_ref(),
            )?;

            if let Some(transfer) = &transfer {
                transfer.enter_unpausable()?;
            }
            emit_progress(events, transfer_id, "远端解压中", 0, None);
            let completion_marker =
                join_remote(remote_parent, &format!(".mftp-up-{}.done", uuid_v4()));
            let _marker = self.create_remote_temp_file(session_id, &completion_marker)?;
            let cmd = format!(
                "tar -xzf {} -C {} && printf 1 > {}",
                shell_quote(&remote_archive),
                shell_quote(remote_parent),
                shell_quote(&completion_marker),
            );
            match self.exec_checked_transfer(session_id, &cmd, transfer.as_ref()) {
                Ok(_) => Ok(()),
                Err(error) if stale_app_error(&error) => {
                    emit_progress(events, transfer_id, "确认远端解压结果", 0, None);
                    // Read the already authenticated task connection once. Never
                    // automatically authenticate again or replay remote extraction.
                    let confirmed = self.sftp_conn(session_id).and_then(|connection| {
                        let conn = super::operation_control::lock_connection(&connection)?;
                        Ok(conn.sftp.stat(Path::new(&completion_marker))?.size == Some(1))
                    });
                    if matches!(confirmed, Ok(true)) {
                        Ok(())
                    } else {
                        Err(AppError::custom(CustomErrorCode::SftpCommitUnconfirmed)
                            .with_arg("cause", error.code))
                    }
                }
                Err(error) => Err(error),
            }
        })
    }

    /// Upload a local directory recursively over SFTP.
    fn sftp_upload_dir_direct(
        &self,
        session_id: &str,
        local_dir: &str,
        remote_parent: &str,
        remote_name: &str,
        events: Option<&EventSink>,
        transfer_id: Option<&str>,
    ) -> AppResult<()> {
        let transfer = self.transfer_guard(transfer_id);
        if let Some(transfer) = &transfer {
            transfer.attach(events);
        }
        super::operation_control::run(transfer.as_ref(), || {
            emit_scan_progress(events, transfer_id, "扫描中", 0);
            if let Some(transfer) = &transfer {
                transfer.check()?;
            }
            let remote_root = join_remote(remote_parent, remote_name);
            let plan = build_upload_plan(local_dir, &remote_root, |count| {
                emit_scan_progress(events, transfer_id, "扫描中", count);
            })?;
            if let Some(transfer) = &transfer {
                transfer.check()?;
            }

            let total = plan.total_file_bytes;
            let total_for_progress = if total == 0 { Some(1) } else { Some(total) };
            let mut uploaded = 0u64;
            let mut last_emit = Instant::now();
            emit_progress(events, transfer_id, "创建目录中", 0, total_for_progress);

            for entry in plan.entries {
                if let Some(transfer) = &transfer {
                    transfer.check()?;
                }

                match entry.kind {
                    UploadEntryKind::Directory => {
                        self.sftp_mkdir_existing_ok(session_id, &entry.remote)?;
                        if last_emit.elapsed() >= Duration::from_millis(120) {
                            emit_progress(
                                events,
                                transfer_id,
                                "上传文件夹中",
                                uploaded,
                                total_for_progress,
                            );
                            last_emit = Instant::now();
                        }
                    }
                    UploadEntryKind::File { size } => {
                        self.sftp_mkdir_existing_ok(session_id, &remote_parent_of(&entry.remote))?;
                        let temp_remote = remote_temp_sibling(&entry.remote);
                        let _remote_temp =
                            self.create_remote_temp_file(session_id, &temp_remote)?;
                        self.upload_local_file_to_remote(
                            session_id,
                            &entry.local,
                            &temp_remote,
                            TransferProgressContext {
                                events,
                                transfer_id,
                                phase: "上传文件夹中",
                                completed_before: uploaded,
                                total: Some(total),
                            },
                            transfer.as_ref(),
                        )?;
                        if let Some(transfer) = &transfer {
                            transfer.check()?;
                        }
                        self.sftp_rename_overwrite(session_id, &temp_remote, &entry.remote)?;
                        uploaded = uploaded.saturating_add(size);
                        if last_emit.elapsed() >= Duration::from_millis(120) || uploaded >= total {
                            emit_progress(
                                events,
                                transfer_id,
                                "上传文件夹中",
                                uploaded,
                                total_for_progress,
                            );
                            last_emit = Instant::now();
                        }
                    }
                    UploadEntryKind::Symlink { target } => {
                        self.sftp_symlink_overwrite(session_id, &target, &entry.remote)?;
                        if last_emit.elapsed() >= Duration::from_millis(120) {
                            emit_progress(
                                events,
                                transfer_id,
                                "上传文件夹中",
                                uploaded,
                                total_for_progress,
                            );
                            last_emit = Instant::now();
                        }
                    }
                }
            }

            emit_progress(
                events,
                transfer_id,
                "完成",
                total_for_progress.unwrap_or(1),
                total_for_progress,
            );
            Ok(())
        })
    }
}
