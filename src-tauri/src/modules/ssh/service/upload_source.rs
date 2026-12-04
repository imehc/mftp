use crate::error::{AppError, AppResult, CustomErrorCode};
use std::fs::{File, Metadata};
use std::path::Path;
use std::time::SystemTime;

#[derive(PartialEq, Eq)]
pub(super) struct UploadSource {
    size: u64,
    modified: SystemTime,
    #[cfg(unix)]
    identity: (u64, u64),
}

impl UploadSource {
    fn from_metadata(metadata: &Metadata) -> AppResult<Self> {
        Ok(Self {
            size: metadata.len(),
            modified: metadata.modified()?,
            #[cfg(unix)]
            identity: {
                use std::os::unix::fs::MetadataExt;
                (metadata.dev(), metadata.ino())
            },
        })
    }

    pub(super) fn capture(path: &Path, file: &File) -> AppResult<Self> {
        let source = Self::from_metadata(&file.metadata()?)?;
        source.verify(path, file)?;
        Ok(source)
    }

    pub(super) fn verify(&self, path: &Path, file: &File) -> AppResult<()> {
        if *self != Self::from_metadata(&file.metadata()?)?
            || *self != Self::from_metadata(&std::fs::metadata(path)?)?
        {
            return Err(AppError::custom(CustomErrorCode::SftpSourceChanged));
        }
        Ok(())
    }
}

/// A paused upload keeps its exclusive temporary path. Verify the entire stored
/// prefix before appending; length alone cannot detect a replaced remote file.
pub(super) fn verify_prefix(
    local: &mut File,
    sftp: &super::logged_sftp::LoggedSftp,
    path: &Path,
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
