use super::super::ports::emit_progress;
use super::super::ports::EventSink;
use super::errors::stale_session_error;
use super::path_utils::{
    is_protected_remote_path, local_temp_sibling, remote_temp_sibling, rename_local_file_overwrite,
    shell_quote,
};
use super::transfer_models::TransferProgressContext;
use super::transfer_models::{sftp_entries, sftp_file_info};
use super::types::{Manager, SftpConn};
use crate::error::{AppError, AppResult, CustomErrorCode};
use crate::modules::ssh::{SftpEntry, SftpFileInfo};
use std::path::Path;

impl Manager {
    fn read_sftp<T>(
        &self,
        session_id: &str,
        read: impl FnOnce(&SftpConn) -> Result<T, ssh2::Error>,
    ) -> AppResult<T> {
        let conn = self.sftp_conn(session_id)?;
        let result = {
            let guard = super::operation_control::lock_connection(&conn)?;
            read(&guard)
        };
        if result.as_ref().is_err_and(stale_session_error) {
            self.remove_sftp_conn_if_current(session_id, &conn);
        }
        result.map_err(AppError::from)
    }

    pub fn sftp_home(&self, session_id: &str) -> AppResult<String> {
        // realpath(".") resolves the login directory.
        let home = self.read_sftp(session_id, |conn| conn.sftp.realpath(Path::new(".")))?;
        Ok(home.to_string_lossy().to_string())
    }

    /// Resolve the directory to open first: the host's configured default if it
    /// exists, otherwise the login/home directory, otherwise "/".
    pub fn sftp_start_dir(&self, session_id: &str, preferred: Option<&str>) -> AppResult<String> {
        self.read_sftp(session_id, |conn| {
            if let Some(p) = preferred.map(str::trim).filter(|p| !p.is_empty()) {
                let path = Path::new(p);
                match conn.sftp.stat(path) {
                    Ok(stat) if stat.is_dir() => match conn.sftp.realpath(path) {
                        Ok(real) => return Ok(real.to_string_lossy().into_owned()),
                        Err(error) if stale_session_error(&error) => return Err(error),
                        Err(_) => return Ok(p.to_owned()),
                    },
                    Err(error) if stale_session_error(&error) => return Err(error),
                    _ => {}
                }
            }
            match conn.sftp.realpath(Path::new(".")) {
                Ok(home) => Ok(home.to_string_lossy().into_owned()),
                Err(error) if stale_session_error(&error) => Err(error),
                Err(_) => Ok("/".into()),
            }
        })
    }

    pub fn sftp_list(&self, session_id: &str, path: &str) -> AppResult<Vec<SftpEntry>> {
        let read_dir = self.read_sftp(session_id, |conn| conn.sftp.readdir(Path::new(path)))?;
        Ok(sftp_entries(path, read_dir))
    }

    pub fn sftp_info(&self, session_id: &str, path: &str) -> AppResult<SftpFileInfo> {
        let stat = self.sftp_lstat_checked(session_id, path)?;
        let created_at = self.sftp_birth_time(session_id, path);
        Ok(sftp_file_info(path, stat, created_at))
    }

    pub fn sftp_mkdir(&self, session_id: &str, path: &str) -> AppResult<()> {
        let conn = self.sftp_conn(session_id)?;
        let conn = super::operation_control::lock_connection(&conn)?;
        conn.sftp.mkdir(Path::new(path), 0o755)?;
        Ok(())
    }

    pub fn sftp_rename(&self, session_id: &str, from: &str, to: &str) -> AppResult<()> {
        let conn = self.sftp_conn(session_id)?;
        let conn = super::operation_control::lock_connection(&conn)?;
        conn.sftp.rename(Path::new(from), Path::new(to), None)?;
        Ok(())
    }

    pub(crate) fn sftp_delete(
        &self,
        session_id: &str,
        path: &str,
        is_dir: bool,
        events: Option<&EventSink>,
        transfer_id: Option<&str>,
    ) -> AppResult<()> {
        if is_protected_remote_path(path) {
            return Err(AppError::custom(CustomErrorCode::SftpProtectedPath));
        }

        if is_dir {
            emit_progress(events, transfer_id, "远端删除中", 0, None);
            let transfer = self.transfer_guard(transfer_id);
            if let Some(transfer) = &transfer {
                transfer.attach(events);
            }
            if let Some(transfer) = &transfer {
                transfer.enter_unpausable()?;
            }
            super::operation_control::run(transfer.as_ref(), || {
                self.exec_checked_transfer(
                    session_id,
                    &format!("rm -rf -- {}", shell_quote(path)),
                    transfer.as_ref(),
                )
            })?;
            emit_progress(events, transfer_id, "完成", 1, Some(1));
            return Ok(());
        }

        let conn = self.sftp_conn(session_id)?;
        let conn = super::operation_control::lock_connection(&conn)?;
        conn.sftp.unlink(Path::new(path))?;
        Ok(())
    }

    /// Download a remote file to a local path.
    pub(crate) fn sftp_download(
        &self,
        session_id: &str,
        remote: &str,
        local: &str,
        events: Option<&EventSink>,
        transfer_id: Option<&str>,
    ) -> AppResult<()> {
        let transfer = self.transfer_guard(transfer_id);
        if let Some(transfer) = &transfer {
            transfer.attach(events);
        }
        super::operation_control::run(transfer.as_ref(), || {
            let final_path = Path::new(local);
            let temp_local = local_temp_sibling(final_path);
            let _temp_cleanup = self.track_local_temp(temp_local.clone())?;
            self.download_remote_file_to_local(
                session_id,
                remote,
                &temp_local,
                None,
                TransferProgressContext {
                    events,
                    transfer_id,
                    phase: "下载中",
                    completed_before: 0,
                    total: None,
                },
                transfer.as_ref(),
            )?;
            let transferred = std::fs::metadata(&temp_local)?.len();
            rename_local_file_overwrite(&temp_local, final_path)?;
            emit_progress(events, transfer_id, "完成", transferred, Some(transferred));
            Ok(())
        })
    }

    /// Upload a local file to a remote path.
    pub(crate) fn sftp_upload(
        &self,
        session_id: &str,
        local: &str,
        remote: &str,
        events: Option<&EventSink>,
        transfer_id: Option<&str>,
    ) -> AppResult<()> {
        let transfer = self.transfer_guard(transfer_id);
        if let Some(transfer) = &transfer {
            transfer.attach(events);
        }
        super::operation_control::run(transfer.as_ref(), || {
            let total = std::fs::metadata(local)?.len();
            let temp_remote = remote_temp_sibling(remote);
            emit_progress(events, transfer_id, "上传中", 0, Some(total));
            if let Some(transfer) = &transfer {
                transfer.check()?;
            }
            let _remote_temp = self.create_remote_temp_file(session_id, &temp_remote)?;
            self.upload_local_file_to_remote(
                session_id,
                Path::new(local),
                &temp_remote,
                TransferProgressContext {
                    events,
                    transfer_id,
                    phase: "上传中",
                    completed_before: 0,
                    total: Some(total),
                },
                transfer.as_ref(),
            )?;
            if let Some(transfer) = &transfer {
                transfer.check()?;
            }
            self.sftp_rename_overwrite(session_id, &temp_remote, remote)?;
            emit_progress(events, transfer_id, "完成", total, Some(total));
            Ok(())
        })
    }
}
