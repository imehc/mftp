use super::*;
use flate2::{write::GzEncoder, Compression};
use std::io::Write;
use std::time::{SystemTime, UNIX_EPOCH};

fn temp_dir(name: &str) -> PathBuf {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let dir = std::env::temp_dir().join(format!("mftp-annotations-{name}-{stamp}"));
    fs::create_dir_all(&dir).expect("create temp dir");
    dir
}

fn write_tar_gz(path: &Path, build: impl FnOnce(&mut tar::Builder<GzEncoder<fs::File>>)) {
    let file = fs::File::create(path).expect("create archive");
    let encoder = GzEncoder::new(file, Compression::fast());
    let mut builder = tar::Builder::new(encoder);
    build(&mut builder);
    let encoder = builder.into_inner().expect("finish tar");
    let mut file = encoder.finish().expect("finish gzip");
    file.flush().expect("flush archive");
}

#[test]
fn extract_all_rejects_parent_dir_traversal() {
    let root = temp_dir("traversal");
    let archive = root.join("evil.tar.gz");
    let out = root.join("out");
    fs::create_dir_all(&out).expect("create out");

    write_tar_gz(&archive, |builder| {
        let data = b"evil";
        let mut header = tar::Header::new_gnu();
        header.set_size(data.len() as u64);
        header.set_mode(0o644);
        header.set_cksum();
        // Manually write a path with `..` because `append_data` refuses unsafe paths.
        let name = b"repo-main/../escaped.txt";
        header.as_mut_bytes()[..name.len()].copy_from_slice(name);
        header.set_cksum();
        builder
            .append(&header, &data[..])
            .expect("append traversal entry");
    });

    let err = extract_all(&archive, &out, &AtomicBool::new(false)).expect_err("must reject ..");
    assert_eq!(err.code, CustomErrorCode::PoetryUnsafeArchivePath.as_str());
    assert!(!root.join("escaped.txt").exists());
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn extract_all_skips_symlinks_and_unpacks_regular_files() {
    let root = temp_dir("symlink");
    let archive = root.join("mixed.tar.gz");
    let out = root.join("out");
    fs::create_dir_all(&out).expect("create out");

    write_tar_gz(&archive, |builder| {
        let mut link_header = tar::Header::new_gnu();
        link_header.set_entry_type(tar::EntryType::Symlink);
        link_header.set_size(0);
        link_header.set_mode(0o777);
        builder
            .append_link(&mut link_header, "repo-main/guwen/link.json", "/etc/passwd")
            .expect("append symlink");

        let data = r#"{"title":"静夜思"}"#.as_bytes();
        let mut header = tar::Header::new_gnu();
        header.set_size(data.len() as u64);
        header.set_mode(0o644);
        header.set_cksum();
        builder
            .append_data(&mut header, "repo-main/guwen/ok.json", data)
            .expect("append regular file");
    });

    extract_all(&archive, &out, &AtomicBool::new(false)).expect("unpack succeeds");
    assert!(!out.join("guwen/link.json").exists());
    assert_eq!(
        fs::read_to_string(out.join("guwen/ok.json")).expect("read ok.json"),
        r#"{"title":"静夜思"}"#
    );
    let _ = fs::remove_dir_all(&root);
}
