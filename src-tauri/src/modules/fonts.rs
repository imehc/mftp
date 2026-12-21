//! On-demand download and local disk cache for optional CJK font packs.
//!
//! Only the default WenKai subset is bundled inside the binary; the remaining
//! optional fonts are fetched on first selection from pinned npm CDN mirrors,
//! verified with SHA-256, and persisted under `<app_data_dir>/fonts/`.

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::Duration;

use base64::engine::general_purpose::STANDARD;
use base64::Engine as _;
use futures_util::StreamExt;
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Manager};

use crate::core::hex::encode_hex;
use crate::error::{AppError, AppResult, CustomErrorCode};

const USER_AGENT: &str = concat!("mftp/", env!("CARGO_PKG_VERSION"));
const DOWNLOAD_TIMEOUT: Duration = Duration::from_secs(30);

#[derive(Debug, Clone, Copy)]
pub(crate) struct RemoteFontSpec {
    pub(crate) id: &'static str,
    pub(crate) filename: &'static str,
    pub(crate) urls: &'static [&'static str],
    pub(crate) sha256: &'static str,
    pub(crate) size: u64,
}

const REMOTE_FONTS: &[RemoteFontSpec] = &[
    RemoteFontSpec {
        id: "kuaile",
        filename: "zcool-kuaile-cjk-400.woff2",
        urls: &[
            "https://cdn.jsdelivr.net/npm/@fontsource/zcool-kuaile@5.3.1/files/zcool-kuaile-chinese-simplified-400-normal.woff2",
            "https://unpkg.com/@fontsource/zcool-kuaile@5.3.1/files/zcool-kuaile-chinese-simplified-400-normal.woff2",
        ],
        sha256: "843e756c6f01753694d4f5a4e1a91ab295848131e0ce971580dd876d035713fd",
        size: 726_052,
    },
    RemoteFontSpec {
        id: "longcang",
        filename: "long-cang-cjk-400.woff2",
        urls: &[
            "https://cdn.jsdelivr.net/npm/@fontsource/long-cang@5.3.1/files/long-cang-chinese-simplified-400-normal.woff2",
            "https://unpkg.com/@fontsource/long-cang@5.3.1/files/long-cang-chinese-simplified-400-normal.woff2",
        ],
        sha256: "912bc6f32ee079023e47d37271d6edc7a8380e638f5bae9aad7e5586f09d376b",
        size: 2_453_456,
    },
    RemoteFontSpec {
        id: "pixel",
        filename: "fusion-pixel-8px-cjk-400.woff2",
        urls: &[
            "https://cdn.jsdelivr.net/npm/@fontsource/fusion-pixel-8px-proportional-kr@5.3.1/files/fusion-pixel-8px-proportional-kr-latin-400-normal.woff2",
            "https://unpkg.com/@fontsource/fusion-pixel-8px-proportional-kr@5.3.1/files/fusion-pixel-8px-proportional-kr-latin-400-normal.woff2",
        ],
        sha256: "260eb046c09f6358970c82d12de73bb78d134f0efb66ae1a0b0303f1cb68cc56",
        size: 340_796,
    },
];

fn lookup_font(id: &str) -> AppResult<&'static RemoteFontSpec> {
    REMOTE_FONTS
        .iter()
        .find(|spec| spec.id == id)
        .ok_or_else(|| AppError::custom(CustomErrorCode::FontUnknown).with_arg("font", id))
}

fn fonts_dir(app: &AppHandle) -> AppResult<PathBuf> {
    Ok(app.path().app_data_dir()?.join("fonts"))
}

fn sha256_hex(bytes: &[u8]) -> String {
    let digest = Sha256::digest(bytes);
    encode_hex(&digest)
}

fn cached_font_ids(dir: &Path) -> Vec<String> {
    REMOTE_FONTS
        .iter()
        .filter(|spec| {
            fs::metadata(dir.join(spec.filename))
                .map(|meta| meta.is_file() && meta.len() == spec.size)
                .unwrap_or(false)
        })
        .map(|spec| spec.id.to_string())
        .collect()
}

fn read_verified_cache(dir: &Path, spec: &RemoteFontSpec) -> Option<Vec<u8>> {
    let path = dir.join(spec.filename);
    let bytes = fs::read(&path).ok()?;
    if bytes.len() as u64 == spec.size && sha256_hex(&bytes) == spec.sha256 {
        return Some(bytes);
    }
    let _ = fs::remove_file(&path);
    None
}

fn write_atomic(dir: &Path, filename: &str, bytes: &[u8]) -> AppResult<()> {
    fs::create_dir_all(dir)?;
    let target = dir.join(filename);
    let temp = dir.join(format!("{filename}.{}.part", uuid::Uuid::new_v4()));
    let write_result = (|| -> std::io::Result<()> {
        let mut file = fs::File::create(&temp)?;
        file.write_all(bytes)?;
        file.sync_all()?;
        fs::rename(&temp, &target)?;
        Ok(())
    })();
    if let Err(error) = write_result {
        let _ = fs::remove_file(&temp);
        return Err(error.into());
    }
    Ok(())
}

async fn download_one(
    client: &reqwest::Client,
    url: &str,
    expected_size: u64,
    expected_sha256: &str,
) -> Result<Vec<u8>, AppError> {
    let response = client
        .get(url)
        .send()
        .await
        .map_err(|_| AppError::custom(CustomErrorCode::FontDownload))?;
    if !response.status().is_success() {
        return Err(AppError::custom(CustomErrorCode::FontDownload));
    }
    if let Some(length) = response.content_length() {
        if length != expected_size {
            return Err(AppError::custom(CustomErrorCode::FontChecksum));
        }
    }

    let capacity = usize::try_from(expected_size).unwrap_or(0);
    let mut bytes = Vec::with_capacity(capacity);
    let mut stream = response.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|_| AppError::custom(CustomErrorCode::FontDownload))?;
        if (bytes.len() as u64).saturating_add(chunk.len() as u64) > expected_size {
            return Err(AppError::custom(CustomErrorCode::FontChecksum));
        }
        bytes.extend_from_slice(&chunk);
    }

    if bytes.len() as u64 != expected_size || sha256_hex(&bytes) != expected_sha256 {
        return Err(AppError::custom(CustomErrorCode::FontChecksum));
    }
    Ok(bytes)
}

async fn download_verified(
    client: &reqwest::Client,
    urls: &[&str],
    expected_size: u64,
    expected_sha256: &str,
) -> AppResult<Vec<u8>> {
    let mut last_error: Option<AppError> = None;
    for url in urls {
        match download_one(client, url, expected_size, expected_sha256).await {
            Ok(bytes) => return Ok(bytes),
            Err(error) => last_error = Some(error),
        }
    }
    Err(last_error.unwrap_or_else(|| AppError::custom(CustomErrorCode::FontDownload)))
}

#[tauri::command]
#[specta::specta]
pub async fn cjk_font_status(app: AppHandle) -> AppResult<Vec<String>> {
    let dir = fonts_dir(&app)?;
    Ok(cached_font_ids(&dir))
}

#[tauri::command]
#[specta::specta]
pub async fn cjk_font_load(app: AppHandle, font: String) -> AppResult<String> {
    let spec = lookup_font(&font)?;
    let dir = fonts_dir(&app)?;
    if let Some(bytes) = read_verified_cache(&dir, spec) {
        return Ok(STANDARD.encode(&bytes));
    }

    let client = reqwest::Client::builder()
        .user_agent(USER_AGENT)
        .timeout(DOWNLOAD_TIMEOUT)
        .build()
        .map_err(|_| AppError::custom(CustomErrorCode::FontDownload))?;

    let bytes = download_verified(&client, spec.urls, spec.size, spec.sha256).await?;
    write_atomic(&dir, spec.filename, &bytes)?;
    Ok(STANDARD.encode(&bytes))
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    fn temp_dir(label: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("mftp-fonts-{label}-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    async fn spawn_http_once(status: &str, body: Vec<u8>) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let status = status.to_string();
        tokio::spawn(async move {
            let (mut socket, _) = listener.accept().await.unwrap();
            let mut req = [0u8; 1024];
            let _ = socket.read(&mut req).await;
            let header = format!(
                "HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                body.len()
            );
            let _ = socket.write_all(header.as_bytes()).await;
            let _ = socket.write_all(&body).await;
            let _ = socket.shutdown().await;
        });
        format!("http://{addr}/font.woff2")
    }

    #[test]
    fn unknown_font_is_rejected() {
        let err = lookup_font("wenkai").unwrap_err();
        assert_eq!(err.code, CustomErrorCode::FontUnknown.as_str());
    }

    #[test]
    fn verified_cache_reads_valid_file_and_purges_corrupt_file() {
        let dir = temp_dir("cache");
        let payload = b"fake-woff2-payload";
        let sha = sha256_hex(payload);
        let spec = RemoteFontSpec {
            id: "test",
            filename: "test.woff2",
            urls: &[],
            sha256: Box::leak(sha.into_boxed_str()),
            size: payload.len() as u64,
        };

        write_atomic(&dir, spec.filename, payload).unwrap();
        assert_eq!(
            read_verified_cache(&dir, &spec).as_deref(),
            Some(payload.as_slice())
        );

        fs::write(dir.join(spec.filename), b"corrupted-payload!").unwrap();
        assert_eq!(read_verified_cache(&dir, &spec), None);
        assert!(!dir.join(spec.filename).exists());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn cached_font_ids_only_lists_matching_size_files() {
        let dir = temp_dir("status");
        let kuaile = lookup_font("kuaile").unwrap();
        let pixel = lookup_font("pixel").unwrap();
        fs::write(dir.join(kuaile.filename), vec![0u8; kuaile.size as usize]).unwrap();
        fs::write(dir.join(pixel.filename), vec![0u8; 16]).unwrap();

        assert_eq!(cached_font_ids(&dir), vec!["kuaile".to_string()]);
        let _ = fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn download_falls_back_to_second_mirror_and_verifies_checksum() {
        let payload = b"verified-woff2-bytes".to_vec();
        let expected_sha = sha256_hex(&payload);
        let bad_url = spawn_http_once("503 Service Unavailable", b"oops".to_vec()).await;
        let good_url = spawn_http_once("200 OK", payload.clone()).await;

        let client = reqwest::Client::new();
        let urls = [bad_url.as_str(), good_url.as_str()];
        let downloaded = download_verified(&client, &urls, payload.len() as u64, &expected_sha)
            .await
            .unwrap();
        assert_eq!(downloaded, payload);
    }

    #[tokio::test]
    async fn download_rejects_checksum_mismatch() {
        let payload = b"tampered-bytes".to_vec();
        let url = spawn_http_once("200 OK", payload.clone()).await;
        let client = reqwest::Client::new();
        let err = download_verified(
            &client,
            &[url.as_str()],
            payload.len() as u64,
            "0000000000000000000000000000000000000000000000000000000000000000",
        )
        .await
        .unwrap_err();
        assert_eq!(err.code, CustomErrorCode::FontChecksum.as_str());
    }
}
