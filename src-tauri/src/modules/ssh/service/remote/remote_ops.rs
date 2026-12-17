use super::path_utils::{join_remote, shell_quote};
use super::transfer_models::{
    parse_remote_birth_time, DownloadEntry, DownloadEntryKind, DownloadPlan, ScanProgressTracker,
};
use super::types::Manager;
use crate::error::{AppError, AppResult, CustomErrorCode};
use ssh2::{FileStat, RenameFlags};
use std::path::{Path, PathBuf};

/// `stat` returns immediately; a stalled server must not hold the file-info request.
const BIRTH_TIME_TIMEOUT_MS: u32 = 5_000;

// SFTP v3 NO_SUCH_FILE and v4 NO_SUCH_PATH indicate absence. Permission,
// authentication and other failures must not authorize a truncating create.
pub(super) fn remote_file_size(result: Result<FileStat, ssh2::Error>) -> AppResult<Option<u64>> {
    match result {
        Ok(stat) => stat
            .size
            .map(Some)
            .ok_or_else(|| AppError::ssh_invalid_response("SFTP stat response omitted file size")),
        Err(error) if matches!(error.code(), ssh2::ErrorCode::SFTP(2 | 10)) => Ok(None),
        Err(error) => Err(error.into()),
    }
}

impl Manager {
    pub(super) fn sftp_birth_time(&self, session_id: &str, path: &str) -> Option<u64> {
        let path = shell_quote(path);
        let cmd = format!("(stat -c %W -- {path} 2>/dev/null || stat -f %B -- {path} 2>/dev/null)");
        // Best-effort metadata: reuse the cached session; stderr is discarded remotely.
        let Ok((0, stdout)) = self.exec_cached(session_id, &cmd, BIRTH_TIME_TIMEOUT_MS) else {
            return None;
        };
        parse_remote_birth_time(&stdout)
    }

    /// Whether a remote path exists.
    pub fn sftp_exists(&self, session_id: &str, path: &str) -> AppResult<bool> {
        let conn = self.sftp_conn(session_id)?;
        let conn = super::operation_control::lock_connection(&conn)?;
        match conn.sftp.stat(Path::new(path)) {
            Ok(_) => Ok(true),
            Err(error) if matches!(error.code(), ssh2::ErrorCode::SFTP(2 | 10)) => Ok(false),
            Err(error) => Err(error.into()),
        }
    }

    pub(super) fn sftp_mkdir_existing_ok(&self, session_id: &str, path: &str) -> AppResult<()> {
        let connection = self.sftp_conn(session_id)?;
        let conn = super::operation_control::lock_connection(&connection)?;
        match conn.sftp.stat(Path::new(path)) {
            Ok(stat) if stat.is_dir() => return Ok(()),
            Ok(_) => {}
            Err(error) if matches!(error.code(), ssh2::ErrorCode::SFTP(2 | 10)) => {}
            Err(error) => return Err(error.into()),
        }
        match conn.sftp.mkdir(Path::new(path), 0o755) {
            Ok(()) => Ok(()),
            // Only a server-side SFTP failure can be an existing-directory race.
            Err(error) if matches!(error.code(), ssh2::ErrorCode::SFTP(_)) => {
                if conn
                    .sftp
                    .stat(Path::new(path))
                    .is_ok_and(|stat| stat.is_dir())
                {
                    Ok(())
                } else {
                    Err(error.into())
                }
            }
            Err(error) => Err(error.into()),
        }
    }

    pub(super) fn sftp_rename_overwrite(
        &self,
        session_id: &str,
        from: &str,
        to: &str,
    ) -> AppResult<()> {
        let _pause = super::operation_control::block_pause()?;
        let connection = self.sftp_conn(session_id)?;
        let conn = super::operation_control::lock_connection(&connection)?;
        conn.sftp
            .rename(
                Path::new(from),
                Path::new(to),
                Some(RenameFlags::ATOMIC | RenameFlags::OVERWRITE | RenameFlags::NATIVE),
            )
            .map_err(|error| {
                let error = AppError::from(error);
                if super::errors::stale_app_error(&error) {
                    AppError::custom(CustomErrorCode::SftpCommitUnconfirmed)
                        .with_arg("cause", error.code)
                } else {
                    error
                }
            })?;
        Ok(())
    }

    pub(super) fn sftp_symlink_overwrite(
        &self,
        session_id: &str,
        target: &str,
        link: &str,
    ) -> AppResult<()> {
        let connection = self.sftp_conn(session_id)?;
        let conn = super::operation_control::lock_connection(&connection)?;
        match conn.sftp.unlink(Path::new(link)) {
            Ok(()) => {}
            Err(error) if matches!(error.code(), ssh2::ErrorCode::SFTP(2 | 10)) => {}
            Err(error) => return Err(error.into()),
        }
        conn.sftp.symlink(Path::new(target), Path::new(link))?;
        Ok(())
    }

    pub(super) fn sftp_lstat_checked(&self, session_id: &str, path: &str) -> AppResult<FileStat> {
        let connection = self.sftp_conn(session_id)?;
        let conn = super::operation_control::lock_connection(&connection)?;
        Ok(conn.sftp.lstat(Path::new(path))?)
    }

    fn sftp_readdir_checked(
        &self,
        session_id: &str,
        path: &str,
    ) -> AppResult<Vec<(PathBuf, FileStat)>> {
        let connection = self.sftp_conn(session_id)?;
        let conn = super::operation_control::lock_connection(&connection)?;
        Ok(conn.sftp.readdir(Path::new(path))?)
    }

    fn sftp_readlink_checked(&self, session_id: &str, path: &str) -> AppResult<String> {
        let connection = self.sftp_conn(session_id)?;
        let conn = super::operation_control::lock_connection(&connection)?;
        Ok(conn
            .sftp
            .readlink(Path::new(path))?
            .to_string_lossy()
            .into_owned())
    }

    pub(super) fn build_download_plan(
        &self,
        session_id: &str,
        remote_dir: &str,
        local_dir: &str,
        mut on_scan: impl FnMut(u64),
    ) -> AppResult<DownloadPlan> {
        let mut plan = DownloadPlan {
            entries: Vec::new(),
            total_file_bytes: 0,
        };
        let mut tracker = ScanProgressTracker::new();
        self.collect_download_entry(
            session_id,
            remote_dir,
            Path::new(local_dir).to_path_buf(),
            &mut plan,
            &mut tracker,
            &mut on_scan,
        )?;
        tracker.finish(&mut on_scan);
        Ok(plan)
    }

    fn collect_download_entry(
        &self,
        session_id: &str,
        remote: &str,
        local: PathBuf,
        plan: &mut DownloadPlan,
        tracker: &mut ScanProgressTracker,
        on_scan: &mut dyn FnMut(u64),
    ) -> AppResult<()> {
        super::operation_control::checkpoint()?;
        let stat = self.sftp_lstat_checked(session_id, remote)?;
        self.collect_download_stat(session_id, remote, local, stat, plan, tracker, on_scan)
    }

    #[allow(clippy::too_many_arguments)]
    fn collect_download_stat(
        &self,
        session_id: &str,
        remote: &str,
        local: PathBuf,
        stat: FileStat,
        plan: &mut DownloadPlan,
        tracker: &mut ScanProgressTracker,
        on_scan: &mut dyn FnMut(u64),
    ) -> AppResult<()> {
        super::operation_control::checkpoint()?;
        if stat.is_dir() {
            plan.entries.push(DownloadEntry {
                remote: remote.to_string(),
                local: local.clone(),
                kind: DownloadEntryKind::Directory,
            });
            // READDIR attributes are lstat-like (OpenSSH), so reuse them instead
            // of one extra round trip per child.
            let mut seen_names = std::collections::HashSet::new();
            for (path, child) in self.sftp_readdir_checked(session_id, remote)? {
                let Some(name) = path.file_name().and_then(|name| name.to_str()) else {
                    continue;
                };
                if name.is_empty()
                    || name == "."
                    || name == ".."
                    || name.contains('/')
                    || name.contains('\\')
                {
                    continue;
                }
                // Reject duplicate child names returned by a hostile SFTP server
                // (for example a symlink followed by a directory of the same name).
                if !seen_names.insert(name.to_string()) {
                    return Err(AppError::custom(CustomErrorCode::SftpArchiveUnsafePath)
                        .with_arg("path", join_remote(remote, name)));
                }
                let child_remote = join_remote(remote, name);
                if child.perm.is_some() {
                    self.collect_download_stat(
                        session_id,
                        &child_remote,
                        local.join(name),
                        child,
                        plan,
                        tracker,
                        on_scan,
                    )?;
                } else {
                    // Servers may omit attributes; fall back to an explicit lstat.
                    self.collect_download_entry(
                        session_id,
                        &child_remote,
                        local.join(name),
                        plan,
                        tracker,
                        on_scan,
                    )?;
                }
            }
        } else if stat.file_type().is_symlink() {
            let target = self.sftp_readlink_checked(session_id, remote)?;
            tracker.record_file(&mut *on_scan);
            plan.entries.push(DownloadEntry {
                remote: remote.to_string(),
                local,
                kind: DownloadEntryKind::Symlink { target },
            });
        } else if stat.is_file() {
            let size = stat.size.unwrap_or(0);
            plan.total_file_bytes = plan.total_file_bytes.saturating_add(size);
            tracker.record_file(&mut *on_scan);
            plan.entries.push(DownloadEntry {
                remote: remote.to_string(),
                local,
                kind: DownloadEntryKind::File { size },
            });
        } else {
            return Err(
                AppError::custom(CustomErrorCode::SftpUnsupportedFile).with_arg("path", remote)
            );
        }
        Ok(())
    }
}
