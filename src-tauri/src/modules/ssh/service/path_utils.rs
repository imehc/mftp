use crate::error::{AppError, AppResult, CustomErrorCode};
use std::path::{Component, Path, PathBuf};

pub(super) fn uuid_v4() -> String {
    uuid::Uuid::new_v4().to_string()
}

pub(super) fn is_protected_remote_path(path: &str) -> bool {
    let trimmed = path.trim();
    trimmed.is_empty() || trimmed == "/" || trimmed == "." || trimmed == ".."
}

/// Quote an argument for a POSIX shell by wrapping in single quotes.
pub(super) fn shell_quote(s: &str) -> String {
    // Close the quote, insert an escaped single quote, reopen: ' -> '\''
    format!("'{}'", s.replace('\'', "'\\''"))
}

/// Join a remote parent dir and a name with a single "/".
pub(super) fn join_remote(parent: &str, name: &str) -> String {
    if parent.ends_with('/') {
        format!("{parent}{name}")
    } else {
        format!("{parent}/{name}")
    }
}

/// The parent directory of a remote path (POSIX, "/" separators).
pub(super) fn remote_parent_of(path: &str) -> String {
    let trimmed = path.trim_end_matches('/');
    match trimmed.rfind('/') {
        Some(0) | None => "/".to_string(),
        Some(idx) => trimmed[..idx].to_string(),
    }
}

/// The final component of a remote path.
pub(super) fn remote_basename(path: &str) -> String {
    let trimmed = path.trim_end_matches('/');
    match trimmed.rfind('/') {
        Some(idx) => trimmed[idx + 1..].to_string(),
        None => trimmed.to_string(),
    }
}

pub(super) fn remote_temp_sibling(path: &str) -> String {
    let parent = remote_parent_of(path);
    let name = remote_basename(path);
    join_remote(&parent, &format!(".{name}.mftp-part-{}", uuid_v4()))
}

pub(super) fn local_temp_sibling(path: &Path) -> PathBuf {
    let name = path
        .file_name()
        .map(|name| name.to_string_lossy())
        .unwrap_or_else(|| "download".into());
    path.with_file_name(format!(".{name}.mftp-part-{}", uuid_v4()))
}

/// Ensure `dir` stays within `root` without traversing any existing symlink, creating
/// missing directories step by step.
pub(super) fn ensure_safe_dir_under(root: &Path, dir: &Path) -> AppResult<()> {
    match std::fs::symlink_metadata(root) {
        Ok(meta) if meta.file_type().is_symlink() || !meta.is_dir() => {
            return Err(AppError::custom(CustomErrorCode::SftpArchiveUnsafePath)
                .with_arg("path", root.display()));
        }
        Ok(_) => {}
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            std::fs::create_dir_all(root)?;
        }
        Err(error) => return Err(error.into()),
    }
    let rel = dir.strip_prefix(root).map_err(|_| {
        AppError::custom(CustomErrorCode::SftpArchiveUnsafePath).with_arg("path", dir.display())
    })?;
    let mut current = root.to_path_buf();
    for component in rel.components() {
        let Component::Normal(segment) = component else {
            return Err(AppError::custom(CustomErrorCode::SftpArchiveUnsafePath)
                .with_arg("path", dir.display()));
        };
        current.push(segment);
        match std::fs::symlink_metadata(&current) {
            Ok(meta) if meta.file_type().is_symlink() || !meta.is_dir() => {
                return Err(AppError::custom(CustomErrorCode::SftpArchiveUnsafePath)
                    .with_arg("path", current.display()));
            }
            Ok(_) => {}
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                std::fs::create_dir(&current)?;
            }
            Err(error) => return Err(error.into()),
        }
    }
    Ok(())
}

/// Ensure a file or symlink leaf path has only safe non-symlink directory ancestors inside `root`.
pub(super) fn ensure_safe_leaf_parent(root: &Path, leaf: &Path) -> AppResult<()> {
    let rel = leaf.strip_prefix(root).map_err(|_| {
        AppError::custom(CustomErrorCode::SftpArchiveUnsafePath).with_arg("path", leaf.display())
    })?;
    if rel.as_os_str().is_empty()
        || !rel
            .components()
            .all(|component| matches!(component, Component::Normal(_)))
    {
        return Err(AppError::custom(CustomErrorCode::SftpArchiveUnsafePath)
            .with_arg("path", leaf.display()));
    }
    let parent = leaf.parent().unwrap_or(root);
    ensure_safe_dir_under(root, parent)
}

/// Reject symlinks whose target is absolute or escapes `root` when resolved from `link_path`.
pub(super) fn validate_local_symlink_target(
    root: &Path,
    link_path: &Path,
    target: &str,
) -> AppResult<()> {
    let target_path = Path::new(target);
    if target.is_empty()
        || target.starts_with('/')
        || target.starts_with('\\')
        || target_path.is_absolute()
    {
        return Err(AppError::custom(CustomErrorCode::SftpArchiveUnsafePath)
            .with_arg("path", link_path.display()));
    }
    let rel_parent = link_path
        .parent()
        .and_then(|parent| parent.strip_prefix(root).ok())
        .ok_or_else(|| {
            AppError::custom(CustomErrorCode::SftpArchiveUnsafePath)
                .with_arg("path", link_path.display())
        })?;
    let mut depth: isize = rel_parent
        .components()
        .filter(|component| matches!(component, Component::Normal(_)))
        .count() as isize;
    for component in target_path.components() {
        match component {
            Component::CurDir => {}
            Component::Normal(_) => depth += 1,
            Component::ParentDir => {
                depth -= 1;
                if depth < 0 {
                    return Err(AppError::custom(CustomErrorCode::SftpArchiveUnsafePath)
                        .with_arg("path", link_path.display()));
                }
            }
            Component::RootDir | Component::Prefix(_) => {
                return Err(AppError::custom(CustomErrorCode::SftpArchiveUnsafePath)
                    .with_arg("path", link_path.display()));
            }
        }
    }
    Ok(())
}

pub(super) fn rename_local_file_overwrite(from: &Path, to: &Path) -> AppResult<()> {
    // Inspect the leaf itself (never follow symlinks) so dangling symlinks and
    // symlinks-to-directories are handled accurately.
    let existing = match std::fs::symlink_metadata(to) {
        Ok(meta) if meta.is_dir() => {
            return Err(AppError::custom(CustomErrorCode::SftpTargetIsDirectory)
                .with_arg("path", to.display()));
        }
        Ok(_) => true,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => false,
        Err(error) => return Err(error.into()),
    };
    // On Unix, rename atomically replaces an existing non-directory leaf without
    // unlinking the destination first.
    match std::fs::rename(from, to) {
        Ok(()) => Ok(()),
        Err(_error) if existing && cfg!(windows) => {
            let backup = local_temp_sibling(to);
            std::fs::rename(to, &backup)?;
            match std::fs::rename(from, to) {
                Ok(()) => {
                    let _ = std::fs::remove_file(&backup);
                    Ok(())
                }
                Err(rename_err) => {
                    let _ = std::fs::rename(&backup, to);
                    Err(rename_err.into())
                }
            }
        }
        Err(error) => Err(error.into()),
    }
}

pub(super) fn create_local_symlink_overwrite(target: &str, link: &Path) -> AppResult<()> {
    let existing = match std::fs::symlink_metadata(link) {
        Ok(meta) if meta.is_dir() => {
            return Err(AppError::custom(CustomErrorCode::SftpTargetIsDirectory)
                .with_arg("path", link.display()));
        }
        Ok(_) => true,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => false,
        Err(error) => return Err(error.into()),
    };
    if existing {
        let staging = local_temp_sibling(link);
        create_local_symlink(target, &staging)?;
        if let Err(error) = rename_local_file_overwrite(&staging, link) {
            let _ = std::fs::remove_file(&staging);
            return Err(error);
        }
        return Ok(());
    }
    create_local_symlink(target, link)
}

#[cfg(unix)]
fn create_local_symlink(target: &str, link: &Path) -> AppResult<()> {
    std::os::unix::fs::symlink(target, link)?;
    Ok(())
}

#[cfg(windows)]
fn create_local_symlink(target: &str, link: &Path) -> AppResult<()> {
    std::os::windows::fs::symlink_file(target, link)?;
    Ok(())
}

#[cfg(not(any(unix, windows)))]
fn create_local_symlink(_target: &str, link: &Path) -> AppResult<()> {
    Err(AppError::custom(CustomErrorCode::SftpSymlinkUnsupported).with_arg("path", link.display()))
}

/// Build the shell command to extract `archive` into `dest_dir`, choosing the
/// tool by file extension.
pub(super) fn extract_cmd(archive: &str, dest_dir: &str) -> AppResult<String> {
    let lower = archive.to_lowercase();
    let a = shell_quote(archive);
    let d = shell_quote(dest_dir);
    if lower.ends_with(".zip") {
        Ok(format!("unzip -o {a} -d {d}"))
    } else if lower.ends_with(".tar.gz") || lower.ends_with(".tgz") {
        Ok(format!("tar -xzf {a} -C {d}"))
    } else if lower.ends_with(".tar.bz2") || lower.ends_with(".tbz2") {
        Ok(format!("tar -xjf {a} -C {d}"))
    } else if lower.ends_with(".tar") {
        Ok(format!("tar -xf {a} -C {d}"))
    } else {
        Err(AppError::custom(CustomErrorCode::SftpArchiveUnsupported))
    }
}

#[cfg(test)]
#[path = "path_utils_tests.rs"]
mod tests;
