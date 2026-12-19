use super::*;

#[test]
fn archive_path_rejections_keep_the_offending_path_in_structured_error() {
    for path in ["../escape", "/absolute", "root/../../escape"] {
        assert_eq!(
            archive_entry_target(Path::new("output"), Path::new(path)).unwrap_err(),
            AppError::custom(CustomErrorCode::SftpArchiveUnsafePath).with_arg("path", path),
        );
    }
    assert_eq!(
        archive_entry_target(Path::new("output"), Path::new("root/file.txt")).unwrap(),
        Some(PathBuf::from("output/file.txt")),
    );
}

#[test]
fn non_directory_archive_source_returns_custom_error() {
    let path = std::env::temp_dir().join(format!("mftp-missing-{}", uuid::Uuid::new_v4()));
    assert_eq!(
        pack_clean_tar_gz(path.to_str().unwrap(), "root", &path, None, None, None).unwrap_err(),
        AppError::custom(CustomErrorCode::SftpNotDirectory),
    );
}

#[test]
fn upload_and_archive_preparation_report_scanned_file_counts() {
    use super::super::super::ports::SshEvent;
    use super::super::transfer_models::build_upload_plan;
    use std::sync::{Arc, Mutex};

    let root = std::env::temp_dir().join(format!("mftp-scan-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(root.join("nested")).unwrap();
    std::fs::write(root.join("a.txt"), b"hello").unwrap();
    std::fs::write(root.join("nested/b.txt"), b"world!").unwrap();
    std::fs::write(root.join(".DS_Store"), b"skip").unwrap();
    let archive_path = root.with_extension("tar.gz");

    let mut upload_counts = Vec::new();
    let plan = build_upload_plan(root.to_str().unwrap(), "/remote", |count| {
        upload_counts.push(count);
    })
    .unwrap();
    assert_eq!(plan.total_file_bytes, 15);
    assert_eq!(upload_counts.last().copied(), Some(3));

    let events_log = Arc::new(Mutex::new(Vec::new()));
    let sink_log = events_log.clone();
    let sink: EventSink = Arc::new(move |event| {
        if let SshEvent::Progress(progress) = event {
            sink_log.lock().unwrap().push(progress);
        }
    });
    pack_clean_tar_gz(
        root.to_str().unwrap(),
        "root",
        &archive_path,
        Some(&sink),
        Some("t-scan"),
        None,
    )
    .unwrap();

    let recorded = events_log.lock().unwrap();
    let scan_events: Vec<_> = recorded
        .iter()
        .filter(|item| item.phase == "扫描文件中")
        .collect();
    assert!(!scan_events.is_empty());
    assert_eq!(scan_events.last().unwrap().scanned_files, Some(2));
    assert_eq!(scan_events.last().unwrap().transferred, 0);
    assert_eq!(scan_events.last().unwrap().total, None);
    assert!(recorded
        .iter()
        .any(|item| item.phase == "压缩中" && item.scanned_files.is_none()));

    let _ = std::fs::remove_dir_all(&root);
    let _ = std::fs::remove_file(&archive_path);
}
