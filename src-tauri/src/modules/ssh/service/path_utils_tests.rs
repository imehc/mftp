use super::*;
use std::fs;

fn temp_dir(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("mftp-ssh-path-utils-{name}-{}", uuid_v4()));
    fs::create_dir_all(&dir).unwrap();
    dir
}

#[test]
fn validate_local_symlink_target_allows_internal_relative_and_rejects_escapes() {
    let root = Path::new("/tmp/download");
    let link = root.join("sub/link");
    assert!(validate_local_symlink_target(root, &link, "file.txt").is_ok());
    assert!(validate_local_symlink_target(root, &link, "../sibling.txt").is_ok());
    assert!(validate_local_symlink_target(root, &link, "../../outside").is_err());
    assert!(validate_local_symlink_target(root, &link, "/etc/passwd").is_err());
    assert!(validate_local_symlink_target(root, &link, "\\Windows\\System32").is_err());
    assert!(validate_local_symlink_target(root, &link, "").is_err());
}

#[cfg(unix)]
#[test]
fn ensure_safe_dir_and_leaf_reject_symlink_ancestors() {
    let base = temp_dir("symlink-ancestor");
    let outside = temp_dir("outside");
    let escape = base.join("escape");
    std::os::unix::fs::symlink(&outside, &escape).unwrap();

    assert!(ensure_safe_dir_under(&base, &escape).is_err());
    assert!(ensure_safe_leaf_parent(&base, &escape.join("pwned.txt")).is_err());
    assert!(ensure_safe_leaf_parent(&base, &base.join("safe/nested/file.txt")).is_ok());

    let _ = fs::remove_dir_all(&base);
    let _ = fs::remove_dir_all(&outside);
}

#[cfg(unix)]
#[test]
fn overwrite_helpers_replace_dangling_symlinks_and_reject_real_directories() {
    let base = temp_dir("overwrite");
    let dangling = base.join("dangling");
    std::os::unix::fs::symlink("missing-target", &dangling).unwrap();

    // Replacing a dangling symlink with a new symlink must succeed.
    create_local_symlink_overwrite("new-target", &dangling).unwrap();
    assert_eq!(
        fs::read_link(&dangling).unwrap(),
        PathBuf::from("new-target")
    );

    // Replacing a symlink-to-directory with a regular file must succeed (not error as directory).
    let real_dir = base.join("real-dir");
    fs::create_dir(&real_dir).unwrap();
    let dir_link = base.join("dir-link");
    std::os::unix::fs::symlink(&real_dir, &dir_link).unwrap();
    let src = base.join("incoming.tmp");
    fs::write(&src, b"payload").unwrap();
    rename_local_file_overwrite(&src, &dir_link).unwrap();
    assert_eq!(fs::read(&dir_link).unwrap(), b"payload");
    assert!(real_dir.is_dir());

    // Replacing a real directory must still fail with SftpTargetIsDirectory.
    let src2 = base.join("incoming2.tmp");
    fs::write(&src2, b"payload2").unwrap();
    let err = rename_local_file_overwrite(&src2, &real_dir).unwrap_err();
    assert_eq!(err.code, CustomErrorCode::SftpTargetIsDirectory.as_str());

    let _ = fs::remove_dir_all(&base);
}
