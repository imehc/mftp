use super::*;
use crate::core::diagnostics::DiagnosticDetail;
use std::net::TcpListener;
use std::thread;
use std::time::Instant;

const FULL: &str = "HTTP/1.1 200 OK\r\nContent-Length: 8\r\n\r\nabcdefgh";
const REST: &str =
    "HTTP/1.1 206 Partial Content\r\nContent-Range: bytes 3-7/8\r\nContent-Length: 5\r\n\r\ndefgh";

struct Fixture {
    dir: PathBuf,
    input: AndroidUpdateDownloadInput,
    diagnostics: Diagnostics,
    progress: Vec<AndroidUpdateProgress>,
    cancel: AtomicBool,
}

impl Fixture {
    fn new() -> Self {
        let dir = std::env::temp_dir().join(format!("mftp-apk-{}", uuid::Uuid::new_v4()));
        fs::create_dir(&dir).unwrap();
        Self {
            dir,
            input: AndroidUpdateDownloadInput {
                url: "https://example.invalid/update.apk".into(),
                version_code: 3001,
                size: 8,
                sha256: crate::core::hex::encode_hex(&Sha256::digest(b"abcdefgh")),
            },
            diagnostics: Diagnostics::default(),
            progress: Vec::new(),
            cancel: AtomicBool::new(false),
        }
    }

    fn part(&self) -> PathBuf {
        part_path(
            &self.dir,
            self.input.version_code,
            &self.input.sha256,
            self.input.size,
        )
    }

    fn run(&mut self) -> AppResult<AndroidUpdateDownload> {
        self.progress.clear();
        let log = self
            .diagnostics
            .begin("updater", "android_download", &self.input.url);
        context::run(log, || {
            fetch(
                &self.dir,
                &self.diagnostics,
                Some("download-id"),
                &self.input,
                &self.cancel,
                |progress| self.progress.push(progress),
            )
        })
    }

    fn serve(
        &mut self,
        exchanges: Vec<(Option<u64>, &'static str)>,
    ) -> AppResult<AndroidUpdateDownload> {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        self.input.url = format!("http://{}/update.apk", listener.local_addr().unwrap());
        listener.set_nonblocking(true).unwrap();
        let server = thread::spawn(move || {
            for (offset, response) in exchanges {
                let start = Instant::now();
                let mut socket = loop {
                    match listener.accept() {
                        Ok((socket, _)) => break socket,
                        Err(error) if error.kind() == ErrorKind::WouldBlock => {
                            assert!(
                                start.elapsed() < Duration::from_secs(5),
                                "missing download request"
                            );
                            thread::sleep(Duration::from_millis(5));
                        }
                        Err(error) => panic!("{error}"),
                    }
                };
                socket.set_nonblocking(false).unwrap();
                socket
                    .set_read_timeout(Some(Duration::from_secs(5)))
                    .unwrap();
                let mut bytes = Vec::new();
                let mut buffer = [0u8; 1024];
                while !bytes.windows(4).any(|part| part == b"\r\n\r\n") {
                    let count = socket.read(&mut buffer).unwrap();
                    assert!(count > 0 && bytes.len() < 8192);
                    bytes.extend_from_slice(&buffer[..count]);
                }
                let request = String::from_utf8(bytes).unwrap().to_ascii_lowercase();
                assert!(request.contains("accept-encoding: identity\r\n"));
                assert_eq!(
                    request
                        .lines()
                        .find_map(|line| line.strip_prefix("range: ")),
                    offset.map(|start| format!("bytes={start}-")).as_deref()
                );
                // 每个连接只处理一次请求；显式关闭避免客户端复用已关闭的连接。
                let response = response.replacen("\r\n\r\n", "\r\nConnection: close\r\n\r\n", 1);
                let _ = socket.write_all(response.as_bytes());
            }
        });
        let result = self.run();
        server.join().unwrap();
        result
    }
}

impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.dir);
    }
}

#[test]
fn interrupted_download_resumes_after_restart_and_verifies_the_whole_file() {
    let mut f = Fixture::new();
    let error = f
        .serve(vec![(
            None,
            "HTTP/1.1 200 OK\r\nContent-Length: 8\r\n\r\nabc",
        )])
        .unwrap_err();
    assert_eq!(error.args["resumeBytes"], "3");
    assert_eq!(fs::read(f.part()).unwrap(), b"abc");
    assert_eq!(fs::read_dir(&f.dir).unwrap().count(), 1);
    assert_eq!(
        resume_bytes(&f.dir, 3001, &f.input.sha256.to_ascii_uppercase(), 8).unwrap(),
        3
    );
    f.diagnostics = Diagnostics::default();
    let result = f.serve(vec![(Some(3), REST)]).unwrap();
    assert_eq!(fs::read(&result.path).unwrap(), b"abcdefgh");
    assert!(result.path.ends_with(".apk"));
    assert!(!f.part().exists());
    assert_eq!(f.progress[0].downloaded, 3);
    assert_eq!(f.progress.last().unwrap().phase, "verifying");
    assert!(f
        .progress
        .iter()
        .all(|item| item.downloaded >= 3 && item.total == 8));
    let operation = f.diagnostics.snapshot(0).operations.unwrap().remove(0);
    assert!(
        matches!(&operation.details[0], DiagnosticDetail::HttpRequest { headers, .. } if headers.iter().any(|header| header.name == "range" && header.value == "bytes=3-"))
    );
    assert!(
        matches!(&operation.details[1], DiagnosticDetail::HttpResponse { status:206, body, .. } if body.text.is_empty() && body.received_bytes == 5.0 && body.end == DiagnosticBodyEnd::Complete)
    );
    assert_eq!(f.run().unwrap().path, result.path);
    assert_eq!(f.progress.len(), 1);
}

#[test]
fn ignored_range_replaces_partial_instead_of_appending() {
    let mut f = Fixture::new();
    fs::write(f.part(), b"bad").unwrap();
    let result = f.serve(vec![(Some(3), FULL)]).unwrap();
    assert_eq!(fs::read(result.path).unwrap(), b"abcdefgh");
    assert!(f
        .progress
        .iter()
        .any(|item| item.phase == "downloading" && item.downloaded == 0));
}

#[test]
fn rejected_or_inconsistent_range_retries_once_without_a_range() {
    for rejected in [
        "HTTP/1.1 416 Range Not Satisfiable\r\nContent-Range: bytes */8\r\n\r\n",
        "HTTP/1.1 206 Partial Content\r\nContent-Range: bytes 2-7/8\r\n\r\ncdefgh",
        "HTTP/1.1 206 Partial Content\r\nContent-Range: bytes 3-7/9\r\n\r\ndefgh",
        "HTTP/1.1 206 Partial Content\r\nContent-Range: bytes 3-7/8\r\nContent-Length: 4\r\n\r\ndefg",
        "HTTP/1.1 206 Partial Content\r\n\r\ndefgh",
    ] {
        let mut f = Fixture::new();
        fs::write(f.part(), b"abc").unwrap();
        let result = f.serve(vec![(Some(3), rejected), (None, FULL)]).unwrap();
        assert_eq!(fs::read(result.path).unwrap(), b"abcdefgh");
        assert!(f.diagnostics.snapshot(0).operations.unwrap().iter().any(|op| op.correlation_id.as_deref() == Some("download-id")));
    }
}

#[test]
fn external_failures_do_not_lose_an_existing_prefix_or_loop_after_fallback() {
    let mut f = Fixture::new();
    fs::write(f.part(), b"abc").unwrap();
    let refused = "HTTP/1.1 416 Range Not Satisfiable\r\nContent-Length: 0\r\n\r\n";
    let error = f
        .serve(vec![(Some(3), refused), (None, refused)])
        .unwrap_err();
    assert_eq!(error.args["resumeBytes"], "3");
    assert_eq!(fs::read(f.part()).unwrap(), b"abc");
    let redirect = "HTTP/1.1 302 Moved\r\nLocation: http://example.invalid/elsewhere\r\n\r\n";
    assert!(f.serve(vec![(Some(3), redirect)]).is_err());
    assert_eq!(fs::read(f.part()).unwrap(), b"abc");
}

#[test]
fn corrupted_prefix_or_overlong_stream_never_becomes_installable() {
    for response in [REST, "HTTP/1.1 200 OK\r\n\r\nabcdefghi"] {
        let mut f = Fixture::new();
        fs::write(f.part(), b"bad").unwrap();
        let error = f.serve(vec![(Some(3), response)]).unwrap_err();
        assert!(!error.args.contains_key("resumeBytes"));
        assert_eq!(fs::read_dir(&f.dir).unwrap().count(), 0);
    }
}

#[test]
fn fresh_manifest_does_not_mix_downloads_or_remove_unrelated_files() {
    let mut f = Fixture::new();
    let previous = f.part();
    let unrelated = f.dir.join("other.apk");
    fs::write(&previous, b"abc").unwrap();
    fs::write(&unrelated, b"other").unwrap();
    assert_eq!(resume_bytes(&f.dir, 3001, &"b".repeat(64), 8).unwrap(), 0);
    assert_eq!(resume_bytes(&f.dir, 3001, &f.input.sha256, 10).unwrap(), 0);
    f.input.version_code += 1;
    let result = f.serve(vec![(None, FULL)]).unwrap();
    assert_eq!(result.version_code, 3002);
    assert!(!previous.exists());
    assert!(unrelated.exists());
}

#[test]
fn next_check_cleans_installed_versions_but_preserves_newer_downloads() {
    let mut f = Fixture::new();
    let installed = f.serve(vec![(None, FULL)]).unwrap();
    let older = part_path(&f.dir, 3000, &f.input.sha256, 8);
    let unrelated = f.dir.join("update-notes.apk");
    f.input.version_code = 3002;
    for path in [&older, &unrelated, &f.part()] {
        fs::write(path, b"abc").unwrap();
    }
    prune_installed(&f.dir, 3001).unwrap();
    assert!(!Path::new(&installed.path).exists());
    assert!(!older.exists());
    assert_eq!(fs::read(unrelated).unwrap(), b"abc");
    assert_eq!(fs::read(f.part()).unwrap(), b"abc");
}

#[test]
fn complete_part_left_by_process_exit_is_verified_offline() {
    let mut f = Fixture::new();
    fs::write(f.part(), b"abcdefgh").unwrap();
    let result = f.run().unwrap();
    assert_eq!(fs::read(result.path).unwrap(), b"abcdefgh");
    assert!(!f.part().exists());
}

#[test]
fn explicit_cancellation_discards_the_partial_download() {
    let mut f = Fixture::new();
    fs::write(f.part(), b"abc").unwrap();
    f.cancel.store(true, Ordering::Relaxed);
    let error = f.run().unwrap_err();
    assert_eq!(error.code, "updater:download_cancelled");
    assert!(!f.part().exists());
}

#[test]
fn validates_download_identity_before_constructing_cache_paths() {
    let f = Fixture::new();
    validate(&f.input).unwrap();
    for url in [
        "http://example.invalid/update.apk",
        "https://user:pass@example.invalid/app.apk",
    ] {
        let mut input = f.input.clone();
        input.url = url.into();
        assert!(validate(&input).is_err());
    }
    let mut input = f.input.clone();
    input.size = MAX_APK_BYTES + 1;
    assert!(validate(&input).is_err());
    input.size = 8;
    input.sha256 = "../".repeat(22);
    assert!(validate(&input).is_err());
}
