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
