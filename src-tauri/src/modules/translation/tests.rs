use super::{catalog, download, files, TranslationService};
use crate::core::{diagnostics::Diagnostics, operations::Operations};
use reqwest::StatusCode;
use std::{
    fs,
    io::{Read, Write},
    net::TcpListener,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
};

const MT2_Q4: &str = "hy-mt2-1.8b-q4-k-m";
const MT3_Q4: &str = "hy-mt3-1.8b-q4-k-m";

struct Fixture(std::path::PathBuf);
impl Fixture {
    fn new() -> Self {
        let root = std::env::temp_dir().join(format!("translation-test-{}", uuid::Uuid::new_v4()));
        fs::create_dir(&root).unwrap();
        Self(root)
    }
}
impl Drop for Fixture {
    fn drop(&mut self) {
        fs::remove_dir_all(&self.0).unwrap();
    }
}

#[test]
fn cancellation_retains_admission_until_actual_worker_exit() {
    let fixture = Fixture::new();
    let operations = Arc::new(Operations::default());
    let service = Arc::new(TranslationService::new(
        fixture.0.clone(),
        operations.clone(),
    ));
    let id = uuid::Uuid::new_v4().to_string();
    let worker = service.begin("main".into(), id.clone(), MT2_Q4).unwrap();
    service.cancel("other", &id);
    assert!(!worker.cancel.load(Ordering::Acquire));
    service.cancel("main", &id);
    assert!(worker.cancel.load(Ordering::Acquire));
    assert!(service.is_busy());
    assert!(service.clear().is_err());
    assert!(service
        .begin("main".into(), uuid::Uuid::new_v4().to_string(), MT3_Q4)
        .is_err());
    assert!(!operations.wait_idle(std::time::Duration::from_millis(1)));
    drop(worker);
    assert!(!service.is_busy());
    assert!(operations.wait_idle(std::time::Duration::from_millis(1)));
}

#[test]
fn selection_is_versioned_and_unknown_models_do_not_replace_it() {
    let fixture = Fixture::new();
    files::select(&fixture.0, MT2_Q4).unwrap();
    files::select(&fixture.0, MT3_Q4).unwrap();
    assert!(files::select(&fixture.0, "../../unknown").is_err());
    assert_eq!(
        files::preference(&fixture.0).unwrap().as_deref(),
        Some(MT3_Q4)
    );
    fs::write(
        fixture.0.join("selection.json"),
        r#"{"version":2,"selected":"future"}"#,
    )
    .unwrap();
    assert!(files::preference(&fixture.0).is_err());
}

#[test]
fn range_validation_restarts_only_for_full_responses() {
    assert_eq!(
        download::response_start(StatusCode::OK, None, 1, 3).unwrap(),
        0
    );
    assert_eq!(
        download::response_start(StatusCode::PARTIAL_CONTENT, Some("bytes 1-2/3"), 1, 3).unwrap(),
        1
    );
    for value in [
        "bytes 0-2/3",
        "bytes 1-1/3",
        "bytes 1-2/4",
        "bytes +1-2/3",
        "items 1-2/3",
    ] {
        assert!(download::response_start(StatusCode::PARTIAL_CONTENT, Some(value), 1, 3).is_err());
    }
}

#[test]
fn http_download_failure_uses_translation_error() {
    let fixture = Fixture::new();
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("http://{}/model.gguf", listener.local_addr().unwrap());
    let server = std::thread::spawn(move || {
        let (mut stream, _) = listener.accept().unwrap();
        let mut request = Vec::new();
        let mut byte = [0];
        while !request.ends_with(b"\r\n\r\n") {
            stream.read_exact(&mut byte).unwrap();
            request.push(byte[0]);
        }
        let request = String::from_utf8(request).unwrap().to_ascii_lowercase();
        stream
            .write_all(
                b"HTTP/1.1 503 Service Unavailable\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
            )
            .unwrap();
        request
    });
    let model = catalog::ModelSpec {
        id: "fixture",
        name: "fixture",
        quantization: "fixture",
        profile: catalog::Profile::HyMt2,
        bytes: 3,
        sha256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
        url: Box::leak(url.into_boxed_str()),
        ..*catalog::find(MT2_Q4).unwrap()
    };
    let service = Arc::new(TranslationService::new(
        fixture.0.clone(),
        Arc::new(Operations::default()),
    ));
    let worker = service
        .begin("main".into(), uuid::Uuid::new_v4().to_string(), MT2_Q4)
        .unwrap();
    let error =
        download::install(&fixture.0, &model, &worker, &Diagnostics::default()).unwrap_err();
    let request = server.join().unwrap();
    assert!(request.contains(concat!(
        "user-agent: mftp/",
        env!("CARGO_PKG_VERSION"),
        "\r\n"
    )));
    assert_eq!(error.code, "translation:download");
    assert_eq!(error.args.get("reason").map(String::as_str), Some("status"));
    assert_eq!(error.args.get("status").map(String::as_str), Some("503"));
}

#[test]
fn resumed_download_is_verified_and_binary_is_not_recorded() {
    let fixture = Fixture::new();
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("http://{}/model.gguf", listener.local_addr().unwrap());
    let server = std::thread::spawn(move || {
        let (mut stream, _) = listener.accept().unwrap();
        let mut request = Vec::new();
        let mut byte = [0];
        while !request.ends_with(b"\r\n\r\n") {
            stream.read_exact(&mut byte).unwrap();
            request.push(byte[0]);
        }
        let request = String::from_utf8(request).unwrap().to_lowercase();
        assert!(request.contains("range: bytes=1-"));
        assert!(request.contains("if-range: \"revision\""));
        stream.write_all(b"HTTP/1.1 206 Partial Content\r\nContent-Length: 2\r\nContent-Range: bytes 1-2/3\r\nETag: \"revision\"\r\nConnection: close\r\n\r\nbc").unwrap();
    });
    let model = catalog::ModelSpec {
        id: "fixture",
        name: "fixture",
        quantization: "fixture",
        profile: catalog::Profile::HyMt2,
        bytes: 3,
        sha256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
        url: Box::leak(url.into_boxed_str()),
        ..*catalog::find(MT2_Q4).unwrap()
    };
    fs::write(files::partial_path(&fixture.0, &model), b"a").unwrap();
    fs::write(
        files::partial_path(&fixture.0, &model).with_extension("etag"),
        "\"revision\"",
    )
    .unwrap();
    let service = Arc::new(TranslationService::new(
        fixture.0.clone(),
        Arc::new(Operations::default()),
    ));
    let worker = service
        .begin("main".into(), uuid::Uuid::new_v4().to_string(), MT2_Q4)
        .unwrap();
    let diagnostics = Diagnostics::default();
    download::install(&fixture.0, &model, &worker, &diagnostics).unwrap();
    server.join().unwrap();
    assert_eq!(
        fs::read(files::model_path(&fixture.0, &model)).unwrap(),
        b"abc"
    );
    assert!(!files::partial_path(&fixture.0, &model).exists());
    let snapshot = serde_json::to_value(diagnostics.snapshot(0)).unwrap();
    let response = &snapshot["operations"][0]["details"][1]["body"];
    assert_eq!(response["receivedBytes"], 2.0);
    assert_eq!(response["capturedBytes"], 0);
    assert_eq!(response["text"], "");
    assert!(snapshot["operations"][0]["trace"]["text"]
        .as_str()
        .unwrap()
        .contains("model binary"));
    let installed = files::model_path(&fixture.0, &model);
    assert!(files::verified_path(&installed).exists());
    // A matching marker skips hashing, so a cancelled check still succeeds.
    files::verify_once(&installed, &model, &AtomicBool::new(true)).unwrap();
    fs::write(files::model_path(&fixture.0, &model), b"xyz").unwrap();
    assert_eq!(
        files::verify_once(&installed, &model, &AtomicBool::new(false))
            .unwrap_err()
            .code,
        "translation:checksum"
    );
    assert_eq!(
        files::verify(
            &files::model_path(&fixture.0, &model),
            &model,
            &AtomicBool::new(false)
        )
        .unwrap_err()
        .code,
        "translation:checksum"
    );
    assert_eq!(
        fs::read(files::model_path(&fixture.0, &model)).unwrap(),
        b"xyz"
    );
}

#[test]
#[ignore = "Requires both explicitly supplied official models; uses isolated app data"]
fn installed_models_switch_and_translate_without_network() {
    let fixture = Fixture::new();
    let service = Arc::new(TranslationService::new(
        fixture.0.clone(),
        Arc::new(Operations::default()),
    ));
    for (id, source) in [
        (MT2_Q4, "MFTP_TEST_Q4_FILE"),
        (MT3_Q4, "MFTP_TEST_MT3_Q4_FILE"),
    ] {
        let spec = catalog::find(id).unwrap();
        let original = std::env::var(source).expect("isolated official model path");
        fs::hard_link(original, files::model_path(&fixture.0, spec)).unwrap();

        let worker = service
            .begin("main".into(), uuid::Uuid::new_v4().to_string(), spec.id)
            .unwrap();
        service.select(&worker, spec.id).unwrap();
        let result = service
            .generate(
                &worker,
                &super::model::TranslationRequest {
                    selection_id: None,
                    request_id: worker.id.clone(),
                    model_id: spec.id.into(),
                    source_language: "auto".into(),
                    target_language: "zh-CN".into(),
                    text: "The weather is lovely today. Let's go for a walk in the park.".into(),
                },
                tauri::ipc::Channel::new(|_| Ok(())),
            )
            .unwrap();
        assert!(result.contains("公园"), "{result}");
        println!("{}: {result}", spec.id);
        drop(worker);
        assert!(!service.is_busy());
    }
    assert!(service
        .snapshot()
        .unwrap()
        .models
        .iter()
        .all(|model| model.installed));
    service.clear().unwrap();
    fs::create_dir(&fixture.0).unwrap();
}

#[test]
fn publish_moves_a_new_artifact_into_place() {
    let fixture = Fixture::new();
    let partial = fixture.0.join("model.part");
    let destination = fixture.0.join("model.gguf");
    fs::write(&partial, b"weights").unwrap();

    assert!(files::publish(&partial, &destination).unwrap());
    assert_eq!(fs::read(&destination).unwrap(), b"weights");
    assert!(!partial.exists());
}

#[test]
fn publish_reports_an_existing_artifact_without_replacing_it() {
    let fixture = Fixture::new();
    let partial = fixture.0.join("model.part");
    let destination = fixture.0.join("model.gguf");
    fs::write(&partial, b"partial").unwrap();
    fs::write(&destination, b"installed").unwrap();

    // 目标已存在时不上报“已发布”，由调用方校验既有文件而不是覆盖它。
    assert!(!files::publish(&partial, &destination).unwrap());
    assert_eq!(fs::read(&destination).unwrap(), b"installed");
    assert!(!partial.exists());
}

use super::{
    device::{Device, STORAGE_MARGIN},
    model::{TranslationRequest, TranslationRestriction as Limit},
};
const GIB: u64 = 1024 * 1024 * 1024;
const MT2_STQ: &str = "hy-mt2-1.8b-stq-1.25";
const MT3_STQ: &str = "hy-mt3-1.8b-stq-1.25";

fn mobile_device() -> Device {
    Device {
        mobile: true,
        physical: Some(8 * GIB),
        available: Some(3 * GIB),
        free_disk: Some(4 * GIB),
        q4_validated: true,
        mt3_validated: true,
        prefer_mt3: true,
    }
}
fn spec(id: &str) -> &'static catalog::ModelSpec {
    catalog::CATALOG
        .iter()
        .find(|model| model.id == id)
        .unwrap()
}

#[test]
fn catalog_and_release_gates_are_independent() {
    assert_eq!(
        catalog::available().count(),
        if cfg!(mobile) { 4 } else { 2 }
    );
    let mut device = mobile_device();
    assert_eq!(
        device.restriction(spec(MT3_STQ)),
        Some(Limit::LicenseReview)
    );
    device.mt3_validated = false;
    assert_eq!(
        device.restriction(spec(MT3_Q4)),
        Some(Limit::PendingValidation)
    );
    assert!(device.require(spec(MT3_Q4)).is_err());
    device.q4_validated = false;
    assert_eq!(
        device.restriction(spec(MT2_Q4)),
        Some(Limit::PendingValidation)
    );
    assert!(device.require(spec(MT2_STQ)).is_ok());
    for model in catalog::CATALOG {
        assert_eq!(model.sha256.len(), 64);
        assert_eq!(
            model
                .url
                .split("/resolve/")
                .nth(1)
                .unwrap()
                .split('/')
                .next()
                .unwrap()
                .len(),
            40
        );
        assert_eq!(model.profile.parameters(model.format).format, model.format);
        assert!(model.profile.prompt("auto", "en", "你好").is_ok());
        assert!(model.profile.prompt("auto", "unknown", "你好").is_err());
    }
}

#[test]
fn memory_tiers_pressure_and_explicit_preference_are_distinct() {
    let mut device = mobile_device();
    for physical in [
        None,
        Some(4 * GIB),
        Some(4 * GIB + 1),
        Some(8 * GIB - 1),
        Some(8 * GIB),
    ] {
        device.physical = physical;
        let mut views = catalog::CATALOG
            .iter()
            .map(|m| device.view(m, true, 0))
            .collect::<Vec<_>>();
        let eligible = physical.is_some_and(|n| n > 4 * GIB);
        assert_eq!(device.require(spec(MT2_Q4)).is_ok(), eligible);
        assert_eq!(
            device.choose(&mut views, None),
            if physical == Some(8 * GIB) {
                MT3_Q4
            } else {
                MT2_STQ
            }
        );
        assert_eq!(
            device.choose(&mut views, Some(MT2_Q4)),
            if eligible { MT2_Q4 } else { MT2_STQ }
        );
        assert_eq!(
            views.iter().filter(|m| m.recommendation.is_some()).count(),
            1
        );
    }
    for available in [None, Some(GIB)] {
        device.available = available;
        assert_eq!(
            device.restriction(spec(MT2_Q4)),
            Some(Limit::MemoryPressure)
        );
        assert!(device.require(spec(MT2_STQ)).is_ok());
    }
}

#[test]
fn storage_checks_remaining_bytes_and_never_blocks_an_installation_in_use() {
    let mut device = mobile_device();
    device.free_disk = Some(100 + STORAGE_MARGIN);
    let model = spec(MT2_STQ);
    assert_eq!(
        device.view(model, false, model.bytes - 101).restriction,
        Some(Limit::Storage)
    );
    assert_eq!(
        device.view(model, false, model.bytes - 100).restriction,
        None
    );
    assert_eq!(device.view(model, true, 0).restriction, None);
}

#[test]
fn additional_install_preserves_choice_and_removal_falls_back() {
    let fixture = Fixture::new();
    let service = Arc::new(TranslationService::new(fixture.0.clone(), Arc::default()));
    let device = Device {
        mobile: false,
        ..mobile_device()
    };
    let current = || service.snapshot_for(device).unwrap().selected_id;
    assert!(current().is_empty());
    let record = fixture.0.join("selection.json");
    fs::write(&record, r#"{"version":1,"selected":"obsolete"}"#).unwrap();
    for id in [MT2_Q4, MT3_Q4] {
        let model = spec(id);
        service.pin_selection(device).unwrap();
        fs::File::create(files::model_path(&fixture.0, model))
            .unwrap()
            .set_len(model.bytes)
            .unwrap();
        assert_eq!(current(), MT2_Q4);
    }
    assert_eq!(
        files::preference(&fixture.0).unwrap().as_deref(),
        Some(MT2_Q4)
    );
    for (id, next) in [(MT2_Q4, MT3_Q4), (MT3_Q4, "")] {
        let worker = service
            .begin("main".into(), uuid::Uuid::new_v4().to_string(), id)
            .unwrap();
        service.remove(&worker, id, device).unwrap();
        assert_eq!(current(), next);
    }
    fs::write(&record, b"{").unwrap();
    assert!(service.snapshot_for(device).is_err());
    fs::remove_file(&record).unwrap();
    fs::create_dir(&record).unwrap();
    assert!(service.snapshot_for(device).is_err());
}

#[test]
#[cfg(desktop)]
fn uninstalled_and_stale_requests_do_not_reach_the_engine() {
    let fixture = Fixture::new();
    let service = Arc::new(TranslationService::new(fixture.0.clone(), Arc::default()));
    let worker = service
        .begin("main".into(), uuid::Uuid::new_v4().to_string(), MT2_Q4)
        .unwrap();
    assert_eq!(
        service.select(&worker, MT2_Q4).unwrap_err().code,
        "translation:not_installed"
    );
    // A stale request must fail before touching the invalid contents of a model file.
    let model = spec(MT2_Q4);
    fs::write(files::model_path(&fixture.0, model), b"short").unwrap();
    let request = TranslationRequest {
        selection_id: None,
        request_id: worker.id.clone(),
        model_id: MT2_Q4.into(),
        text: "hello".into(),
        source_language: "auto".into(),
        target_language: "zh-CN".into(),
    };
    assert_eq!(
        service
            .generate(&worker, &request, tauri::ipc::Channel::new(|_| Ok(())))
            .unwrap_err()
            .code,
        "translation:model_changed"
    );
}

#[test]
fn failed_checksum_leaves_other_models_intact_and_allows_retry() {
    let fixture = Fixture::new();
    let service = Arc::new(TranslationService::new(fixture.0.clone(), Arc::default()));
    let worker = service
        .begin("main".into(), uuid::Uuid::new_v4().to_string(), MT2_Q4)
        .unwrap();
    let model = catalog::ModelSpec {
        bytes: 3,
        ..*spec(MT2_Q4)
    };
    let partial = files::partial_path(&fixture.0, &model);
    let existing = files::model_path(&fixture.0, spec(MT3_Q4));
    fs::write(&existing, b"keep").unwrap();
    fs::write(&partial, b"bad").unwrap();
    fs::write(partial.with_extension("etag"), b"bad-tag").unwrap();
    assert_eq!(
        download::install(&fixture.0, &model, &worker, &Diagnostics::default())
            .unwrap_err()
            .code,
        "translation:checksum"
    );
    assert!(!partial.exists() && !partial.with_extension("etag").exists());
    assert_eq!(fs::read(existing).unwrap(), b"keep");
}
