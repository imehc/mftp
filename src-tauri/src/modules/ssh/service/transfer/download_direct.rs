use super::super::ports::{emit_progress, emit_scan_progress, EventSink};
use super::path_utils::{
    create_local_symlink_overwrite, ensure_safe_dir_under, ensure_safe_leaf_parent,
    local_temp_sibling, rename_local_file_overwrite, validate_local_symlink_target,
};
use super::transfer_models::DownloadEntryKind;
use super::transfer_models::TransferProgressContext;
use super::types::Manager;
use crate::error::AppResult;
use std::path::Path;
use std::time::{Duration, Instant};

impl Manager {
    /// Download a remote directory recursively over SFTP.
    pub(super) fn sftp_download_dir_direct(
        &self,
        session_id: &str,
        remote_dir: &str,
        local_dir: &str,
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
            let plan = self.build_download_plan(session_id, remote_dir, local_dir, |count| {
                emit_scan_progress(events, transfer_id, "扫描中", count);
            })?;
            if let Some(transfer) = &transfer {
                transfer.check()?;
            }

            let local_root = Path::new(local_dir);
            let total = plan.total_file_bytes;
            let total_for_progress = if total == 0 { Some(1) } else { Some(total) };
            let mut downloaded = 0u64;
            let mut last_emit = Instant::now();
            emit_progress(events, transfer_id, "创建目录中", 0, total_for_progress);

            for entry in plan.entries {
                if let Some(transfer) = &transfer {
                    transfer.check()?;
                }

                match entry.kind {
                    DownloadEntryKind::Directory => {
                        ensure_safe_dir_under(local_root, &entry.local)?;
                        if last_emit.elapsed() >= Duration::from_millis(120) {
                            emit_progress(
                                events,
                                transfer_id,
                                "下载文件夹中",
                                downloaded,
                                total_for_progress,
                            );
                            last_emit = Instant::now();
                        }
                    }
                    DownloadEntryKind::File { size } => {
                        ensure_safe_leaf_parent(local_root, &entry.local)?;
                        let temp_local = local_temp_sibling(&entry.local);
                        let _temp_cleanup = self.track_local_temp(temp_local.clone())?;
                        let download_res = self.download_remote_file_to_local(
                            session_id,
                            &entry.remote,
                            &temp_local,
                            Some(size),
                            TransferProgressContext {
                                events,
                                transfer_id,
                                phase: "下载文件夹中",
                                completed_before: downloaded,
                                total: Some(total),
                            },
                            transfer.as_ref(),
                        );
                        if let Err(e) = download_res {
                            let _ = std::fs::remove_file(&temp_local);
                            return Err(e);
                        }
                        if let Err(e) = rename_local_file_overwrite(&temp_local, &entry.local) {
                            let _ = std::fs::remove_file(&temp_local);
                            return Err(e);
                        }
                        downloaded = downloaded.saturating_add(size);
                        if last_emit.elapsed() >= Duration::from_millis(120) || downloaded >= total
                        {
                            emit_progress(
                                events,
                                transfer_id,
                                "下载文件夹中",
                                downloaded,
                                total_for_progress,
                            );
                            last_emit = Instant::now();
                        }
                    }
                    DownloadEntryKind::Symlink { target } => {
                        ensure_safe_leaf_parent(local_root, &entry.local)?;
                        validate_local_symlink_target(local_root, &entry.local, &target)?;
                        create_local_symlink_overwrite(&target, &entry.local)?;
                        if last_emit.elapsed() >= Duration::from_millis(120) {
                            emit_progress(
                                events,
                                transfer_id,
                                "下载文件夹中",
                                downloaded,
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
