pub(crate) mod artwork_search;
pub(crate) mod downloader;
mod metadata;
pub(crate) mod repo;

#[cfg(test)]
#[path = "assets_tests.rs"]
mod tests;

use super::invalid;
use crate::error::{AppError, AppResult};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use sha2::{Digest, Sha256};
use std::{
    collections::HashSet,
    fs::{self, File},
    io::{self, ErrorKind, Read, Write},
    path::{Path, PathBuf},
};

pub(crate) const MAX_CACHE_ENTRIES: usize = 50;
pub(crate) const MAX_AUDIO_BYTES: u64 = 512 * 1024 * 1024;
pub(crate) const MAX_DISPLAY_NAME_CHARS: usize = 120;
pub(crate) const MAX_CUSTOM_COVER_INPUT_BYTES: usize = 5 * 1024 * 1024;
pub(crate) const MAX_CUSTOM_COVER_DIM: u32 = 600;

#[derive(Clone, Debug)]
pub(crate) struct MusicAssetPaths {
    root: PathBuf,
}

impl MusicAssetPaths {
    pub(crate) fn new(storage_root: PathBuf) -> Self {
        Self { root: storage_root }
    }

    pub(crate) fn music_dir(&self) -> PathBuf {
        self.root.join("music")
    }

    pub(crate) fn downloads_dir(&self) -> PathBuf {
        self.music_dir().join("downloads")
    }

    pub(crate) fn cache_dir(&self) -> PathBuf {
        self.music_dir().join("cache")
    }

    pub(crate) fn tmp_dir(&self) -> PathBuf {
        self.music_dir().join("tmp")
    }

    pub(crate) fn covers_dir(&self) -> PathBuf {
        self.music_dir().join("covers")
    }

    pub(crate) fn custom_covers_dir(&self) -> PathBuf {
        self.music_dir().join("custom-covers")
    }

    pub(crate) fn ensure_custom_covers_dir(&self) -> AppResult<PathBuf> {
        let dir = self.custom_covers_dir();
        fs::create_dir_all(&dir)?;
        Ok(dir)
    }

    pub(crate) fn custom_cover_path(&self, file_name: &str) -> AppResult<PathBuf> {
        validate_cover_file_name(file_name)?;
        Ok(self.custom_covers_dir().join(file_name))
    }

    pub(crate) fn ensure_downloads_dir(&self) -> AppResult<PathBuf> {
        let dir = self.downloads_dir();
        fs::create_dir_all(&dir)?;
        Ok(dir)
    }

    pub(crate) fn ensure_cache_dir(&self) -> AppResult<PathBuf> {
        let dir = self.cache_dir();
        fs::create_dir_all(&dir)?;
        Ok(dir)
    }

    pub(crate) fn ensure_tmp_dir(&self) -> AppResult<PathBuf> {
        let dir = self.tmp_dir();
        fs::create_dir_all(&dir)?;
        Ok(dir)
    }

    pub(crate) fn download_path(&self, file_name: &str) -> AppResult<PathBuf> {
        validate_file_name(file_name)?;
        Ok(self.downloads_dir().join(file_name))
    }

    pub(crate) fn cache_path(&self, file_name: &str) -> AppResult<PathBuf> {
        validate_file_name(file_name)?;
        Ok(self.cache_dir().join(file_name))
    }

    /// Promotes a verified cache file into `downloads/` without network I/O.
    /// When the cache file may still be held open by playback (notably on Windows),
    /// copies atomically via `.part` and best-effort removes the cache copy.
    pub(crate) fn promote_cache_to_download(
        &self,
        file_name: &str,
        keep_source_if_busy: bool,
    ) -> AppResult<(u64, bool)> {
        let src = self.cache_path(file_name)?;
        let dst_dir = self.ensure_downloads_dir()?;
        let dst = dst_dir.join(file_name);
        let src_len = verify_existing_file(&src, 0)?.ok_or_else(|| {
            AppError::external("music:cache_missing", "Cached audio file is missing")
        })?;
        if !keep_source_if_busy && replace_atomic(&src, &dst).is_ok() {
            return Ok((src_len, true));
        }
        let part = part_path(&dst);
        let copy_result = copy_to_part(&src, &part).and_then(|size| {
            replace_atomic(&part, &dst)?;
            Ok(size)
        });
        match copy_result {
            Ok(size) => {
                let removed = match fs::remove_file(&src) {
                    Ok(()) => true,
                    Err(err) if err.kind() == ErrorKind::NotFound => true,
                    Err(_) => false,
                };
                Ok((size, removed))
            }
            Err(error) => {
                let _ = fs::remove_file(&part);
                Err(error)
            }
        }
    }

    pub(crate) fn cleanup_stale_parts(&self, active_parts: &HashSet<PathBuf>) {
        for dir in [
            self.tmp_dir(),
            self.downloads_dir(),
            self.cache_dir(),
            self.custom_covers_dir(),
        ] {
            let Ok(entries) = fs::read_dir(&dir) else {
                continue;
            };
            for entry in entries.flatten() {
                let path = entry.path();
                if path.extension().and_then(|v| v.to_str()) == Some("part")
                    && !active_parts.contains(&path)
                {
                    let _ = fs::remove_file(&path);
                }
            }
        }
    }

    pub(crate) fn clear_cache_dir(&self) -> AppResult<u32> {
        let dir = self.cache_dir();
        if !dir.try_exists()? {
            return Ok(0);
        }
        let mut removed = 0u32;
        for entry in fs::read_dir(&dir)? {
            let entry = entry?;
            let path = entry.path();
            if entry.file_type()?.is_file() {
                match fs::remove_file(&path) {
                    Ok(()) => removed = removed.saturating_add(1),
                    Err(err) if err.kind() == ErrorKind::NotFound => {}
                    Err(err) => return Err(err.into()),
                }
            }
        }
        let covers = self.covers_dir();
        if covers.try_exists()? {
            let _ = fs::remove_dir_all(&covers);
        }
        Ok(removed)
    }

    pub(crate) fn clear_all_music_files(&self) -> AppResult<()> {
        let dir = self.music_dir();
        if dir.try_exists()? {
            fs::remove_dir_all(&dir)?;
        }
        Ok(())
    }
}

pub(crate) fn file_name_for_key(key: &str) -> String {
    let digest = Sha256::digest(key.as_bytes());
    let mut hex = String::with_capacity(68);
    for byte in digest {
        use std::fmt::Write as _;
        let _ = write!(&mut hex, "{byte:02x}");
    }
    hex.push_str(".m4a");
    hex
}

pub(crate) fn validate_file_name(name: &str) -> AppResult<()> {
    let Some(stem) = name.strip_suffix(".m4a") else {
        return Err(invalid());
    };
    if stem.len() != 64
        || !stem
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
    {
        return Err(invalid());
    }
    Ok(())
}

pub(crate) fn custom_cover_file_name(key: &str) -> String {
    let digest = Sha256::digest(key.as_bytes());
    let mut hex = String::with_capacity(68);
    for byte in digest {
        use std::fmt::Write as _;
        let _ = write!(&mut hex, "{byte:02x}");
    }
    hex.push_str(".jpg");
    hex
}

pub(crate) fn validate_cover_file_name(name: &str) -> AppResult<()> {
    let Some(stem) = name.strip_suffix(".jpg") else {
        return Err(invalid());
    };
    if stem.len() != 64
        || !stem
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
    {
        return Err(invalid());
    }
    Ok(())
}

/// Decodes raw image bytes (PNG/JPEG/WebP), thumbnails to a bounded JPEG (<= 600x600),
/// and writes atomically into `custom-covers/`.
pub(crate) fn store_custom_cover_bytes(
    paths: &MusicAssetPaths,
    key: &str,
    decoded: &[u8],
) -> AppResult<String> {
    if decoded.is_empty() || decoded.len() > MAX_CUSTOM_COVER_INPUT_BYTES {
        return Err(AppError::external(
            "music:artwork_too_large",
            "Artwork image exceeds 5 MiB limit",
        ));
    }
    let img = image::load_from_memory(decoded)
        .map_err(|_| AppError::external("music:artwork_invalid", "Unsupported artwork image"))?;
    let resized = if img.width() > MAX_CUSTOM_COVER_DIM || img.height() > MAX_CUSTOM_COVER_DIM {
        img.thumbnail(MAX_CUSTOM_COVER_DIM, MAX_CUSTOM_COVER_DIM)
    } else {
        img
    };
    let file_name = custom_cover_file_name(key);
    let dir = paths.ensure_custom_covers_dir()?;
    let target = dir.join(&file_name);
    let part = part_path(&target);
    let write_res = (|| -> AppResult<()> {
        let mut file = File::create(&part)?;
        resized
            .to_rgb8()
            .write_to(&mut file, image::ImageFormat::Jpeg)
            .map_err(|_| AppError::external("music:artwork_invalid", "Failed to encode artwork"))?;
        file.flush()?;
        Ok(())
    })();
    if let Err(error) = write_res {
        let _ = fs::remove_file(&part);
        return Err(error);
    }
    if let Err(error) = replace_atomic(&part, &target) {
        let _ = fs::remove_file(&part);
        return Err(error.into());
    }
    Ok(file_name)
}

/// Decodes user-supplied base64 image data, validates and thumbnails to a bounded
/// JPEG (<= 600x600), and writes atomically into `custom-covers/`.
pub(crate) fn store_custom_cover(
    paths: &MusicAssetPaths,
    key: &str,
    data_base64: &str,
) -> AppResult<String> {
    let payload = data_base64
        .trim()
        .strip_prefix("data:")
        .and_then(|rest| rest.split_once(";base64,").map(|(_, b64)| b64))
        .unwrap_or_else(|| data_base64.trim());
    // Quick upper-bound check before allocating decoded bytes.
    if payload.is_empty() || payload.len() > (MAX_CUSTOM_COVER_INPUT_BYTES / 3 + 2) * 4 {
        return Err(AppError::external(
            "music:artwork_too_large",
            "Artwork image exceeds 5 MiB limit",
        ));
    }
    let decoded = BASE64
        .decode(payload)
        .map_err(|_| AppError::external("music:artwork_invalid", "Invalid artwork image data"))?;
    store_custom_cover_bytes(paths, key, &decoded)
}

pub(crate) fn read_custom_cover_data_url(path: &Path) -> AppResult<Option<String>> {
    match fs::read(path) {
        Ok(bytes) if !bytes.is_empty() => Ok(Some(format!(
            "data:image/jpeg;base64,{}",
            BASE64.encode(bytes)
        ))),
        Ok(_) => Ok(None),
        Err(err) if err.kind() == ErrorKind::NotFound => Ok(None),
        Err(err) => Err(err.into()),
    }
}

pub(crate) fn validate_track_key(key: &str) -> AppResult<()> {
    let mut parts = key.split(':');
    let Some("bilibili") = parts.next() else {
        return Err(invalid());
    };
    let Some(video_id) = parts.next() else {
        return Err(invalid());
    };
    let Some(page_raw) = parts.next() else {
        return Err(invalid());
    };
    if parts.next().is_some() {
        return Err(invalid());
    }
    let page: u32 = page_raw.parse().map_err(|_| invalid())?;
    if video_id.len() != 12
        || !video_id.starts_with("BV")
        || !video_id.bytes().all(|b| b.is_ascii_alphanumeric())
        || !(1..=10000).contains(&page)
    {
        return Err(invalid());
    }
    Ok(())
}

pub(crate) fn validate_display_name(raw: &str) -> AppResult<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty()
        || trimmed.chars().count() > MAX_DISPLAY_NAME_CHARS
        || trimmed
            .chars()
            .any(|c| c == '/' || c == '\\' || c.is_control())
    {
        return Err(invalid());
    }
    Ok(trimmed.to_owned())
}

/// Normalizes an upstream track title into a valid initial display name when
/// downloading (e.g., Bilibili titles may contain `/` or exceed 120 chars).
pub(crate) fn default_display_name(title: &str) -> String {
    let cleaned: String = title
        .chars()
        .map(|c| match c {
            '/' | '\\' => ' ',
            c if c.is_control() => ' ',
            other => other,
        })
        .collect();
    let compact: String = cleaned.split_whitespace().collect::<Vec<_>>().join(" ");
    let truncated: String = compact.chars().take(MAX_DISPLAY_NAME_CHARS).collect();
    let trimmed = truncated.trim();
    if trimmed.is_empty() {
        "Untitled".to_owned()
    } else {
        trimmed.to_owned()
    }
}

pub(crate) fn part_path(target: &Path) -> PathBuf {
    let mut os = target.as_os_str().to_os_string();
    os.push(format!(".{}.part", uuid::Uuid::new_v4()));
    PathBuf::from(os)
}

pub(crate) fn finalize_part(part: &Path, target: &Path) -> AppResult<u64> {
    let size = verify_existing_file(part, 0)?
        .ok_or_else(|| AppError::external("music:download", "Downloaded audio file is empty"))?;
    replace_atomic(part, target)?;
    Ok(size)
}

pub(crate) fn verify_existing_file(path: &Path, expected_size: u64) -> AppResult<Option<u64>> {
    match fs::metadata(path) {
        Ok(meta) => {
            if !meta.is_file() {
                return Ok(None);
            }
            let len = meta.len();
            if len == 0 || len > MAX_AUDIO_BYTES {
                return Ok(None);
            }
            if expected_size > 0 && len != expected_size {
                return Ok(None);
            }
            Ok(Some(len))
        }
        Err(err) if err.kind() == ErrorKind::NotFound => Ok(None),
        Err(err) => Err(err.into()),
    }
}

fn copy_to_part(src: &Path, part: &Path) -> AppResult<u64> {
    let mut reader = File::open(src)?;
    let mut writer = File::create(part)?;
    let mut total = 0u64;
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = reader.read(&mut buf)?;
        if n == 0 {
            break;
        }
        total = total.saturating_add(n as u64);
        if total > MAX_AUDIO_BYTES {
            return Err(AppError::external(
                "music:download",
                "Audio file exceeds maximum supported size",
            ));
        }
        writer.write_all(&buf[..n])?;
    }
    if total == 0 {
        return Err(AppError::external(
            "music:download",
            "Cached audio file is empty",
        ));
    }
    writer.sync_all()?;
    Ok(total)
}

fn replace_atomic(src: &Path, dst: &Path) -> io::Result<()> {
    match fs::rename(src, dst) {
        Ok(()) => Ok(()),
        #[cfg(windows)]
        Err(_) if dst.exists() => {
            fs::remove_file(dst)?;
            fs::rename(src, dst)
        }
        Err(error) => Err(error),
    }
}
