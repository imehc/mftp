use super::super::{invalid, model::MusicArtworkCandidate};
use crate::core::{
    activity::{ActivitySink, OperationContext},
    diagnostics::{DiagnosticBodyEnd, Diagnostics},
};
use crate::error::{AppError, AppResult};
use reqwest::blocking::Client;
use serde::Deserialize;
use std::{collections::HashSet, io::Read, sync::Arc, time::Duration};
use url::Url;

const ITUNES_SEARCH_URL: &str = "https://itunes.apple.com/search";
const CLIENT_USER_AGENT: &str = "mftp-client/0.2 (https://github.com/imehc/mftp)";
const MAX_SEARCH_BYTES: u64 = 1024 * 1024;
const MAX_IMAGE_BYTES: u64 = 5 * 1024 * 1024;
const MAX_CANDIDATES: usize = 6;

#[derive(Debug, Deserialize)]
struct ItunesResponse {
    #[serde(default)]
    results: Vec<ItunesItem>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ItunesItem {
    #[serde(default)]
    track_id: Option<i64>,
    #[serde(default)]
    collection_id: Option<i64>,
    #[serde(default)]
    track_name: String,
    #[serde(default)]
    artist_name: String,
    #[serde(default)]
    collection_name: Option<String>,
    #[serde(default)]
    artwork_url100: Option<String>,
}

pub(crate) struct ArtworkSearchClient {
    client: Client,
    diagnostics: Arc<Diagnostics>,
    activity: Arc<dyn ActivitySink>,
}

impl ArtworkSearchClient {
    pub(crate) fn new(
        diagnostics: Arc<Diagnostics>,
        activity: Arc<dyn ActivitySink>,
    ) -> AppResult<Self> {
        let client = Client::builder()
            .user_agent(CLIENT_USER_AGENT)
            .connect_timeout(Duration::from_secs(6))
            .timeout(Duration::from_secs(10))
            .redirect(reqwest::redirect::Policy::limited(3))
            .build()
            .map_err(network)?;
        Ok(Self {
            client,
            diagnostics,
            activity,
        })
    }

    pub(crate) fn search(
        &self,
        title: &str,
        artist: &str,
    ) -> AppResult<Vec<MusicArtworkCandidate>> {
        let clean_title = title.trim();
        let clean_artist = artist.trim();
        if clean_title.is_empty() || clean_title.chars().count() > 160 {
            return Err(invalid());
        }
        if clean_artist.chars().count() > 160 {
            return Err(invalid());
        }
        let term = if clean_artist.is_empty() {
            clean_title.to_owned()
        } else {
            format!("{clean_title} {clean_artist}")
        };
        let mut url = Url::parse(ITUNES_SEARCH_URL).map_err(|_| invalid())?;
        url.query_pairs_mut()
            .append_pair("term", &term)
            .append_pair("media", "music")
            .append_pair("entity", "song")
            .append_pair("limit", "12");

        let mut log = self.diagnostics.begin("music", "artwork_search", "/search");
        let mut context = OperationContext::new("music", "artwork_search", "itunes.apple.com");
        context.operation_id = log.as_ref().map(|l| l.id().to_owned());
        if let Some(log) = &mut log {
            log.http_request(
                "GET",
                url.as_str(),
                vec![("User-Agent".into(), CLIENT_USER_AGENT.as_bytes().to_vec())],
                &[],
            );
        }
        let result = (|| -> AppResult<Vec<MusicArtworkCandidate>> {
            let mut response = self.client.get(url).send().map_err(|err| {
                if let Some(log) = &mut log {
                    log.transport_error(&err);
                }
                network(err)
            })?;
            let status = response.status();
            let headers = response
                .headers()
                .iter()
                .map(|(k, v)| (k.as_str().to_owned(), v.as_bytes().to_vec()))
                .collect();
            if let Some(log) = &mut log {
                log.http_response(status.as_u16(), headers);
            }
            let mut body = Vec::new();
            response
                .by_ref()
                .take(MAX_SEARCH_BYTES + 1)
                .read_to_end(&mut body)
                .map_err(|err| {
                    if let Some(log) = &mut log {
                        log.transport_error(&err);
                    }
                    network(err)
                })?;
            if let Some(log) = &mut log {
                log.response_bytes(&body);
                log.response_end(if body.len() as u64 > MAX_SEARCH_BYTES {
                    DiagnosticBodyEnd::Interrupted
                } else {
                    DiagnosticBodyEnd::Complete
                });
            }
            if !status.is_success() {
                return Err(AppError::external(
                    "music:artwork_network",
                    format!("Artwork search returned HTTP {}", status.as_u16()),
                ));
            }
            let parsed: ItunesResponse = serde_json::from_slice(&body).map_err(|_| {
                AppError::external("music:artwork_parse", "Invalid artwork search response")
            })?;
            Ok(normalize_candidates(parsed.results))
        })();
        if let Some(mut log) = log {
            log.finish(result.as_ref().err());
        }
        let _ = self.activity.record(&context, result.as_ref().err());
        result
    }

    pub(crate) fn fetch_image_bytes(&self, artwork_url: &str) -> AppResult<Vec<u8>> {
        validate_remote_artwork_url(artwork_url)?;
        let mut log = self
            .diagnostics
            .begin("music", "artwork_fetch", artwork_url);
        let mut context = OperationContext::new("music", "artwork_fetch", "mzstatic.com");
        context.operation_id = log.as_ref().map(|l| l.id().to_owned());
        if let Some(log) = &mut log {
            log.http_request(
                "GET",
                artwork_url,
                vec![("User-Agent".into(), CLIENT_USER_AGENT.as_bytes().to_vec())],
                &[],
            );
        }
        let result = (|| -> AppResult<Vec<u8>> {
            let mut response = self.client.get(artwork_url).send().map_err(|err| {
                if let Some(log) = &mut log {
                    log.transport_error(&err);
                }
                network(err)
            })?;
            let status = response.status();
            let headers = response
                .headers()
                .iter()
                .map(|(k, v)| (k.as_str().to_owned(), v.as_bytes().to_vec()))
                .collect();
            if let Some(log) = &mut log {
                log.http_response(status.as_u16(), headers);
            }
            if !status.is_success() {
                return Err(AppError::external(
                    "music:artwork_network",
                    format!("Artwork fetch returned HTTP {}", status.as_u16()),
                ));
            }
            let mut bytes = Vec::new();
            response
                .by_ref()
                .take(MAX_IMAGE_BYTES + 1)
                .read_to_end(&mut bytes)
                .map_err(|err| {
                    if let Some(log) = &mut log {
                        log.transport_error(&err);
                    }
                    network(err)
                })?;
            if let Some(log) = &mut log {
                log.response_end(DiagnosticBodyEnd::Complete);
            }
            if bytes.is_empty() || bytes.len() as u64 > MAX_IMAGE_BYTES {
                return Err(AppError::external(
                    "music:artwork_too_large",
                    "Artwork image exceeds 5 MiB limit",
                ));
            }
            Ok(bytes)
        })();
        if let Some(mut log) = log {
            log.finish(result.as_ref().err());
        }
        let _ = self.activity.record(&context, result.as_ref().err());
        result
    }
}

pub(crate) fn validate_remote_artwork_url(raw: &str) -> AppResult<()> {
    let url = Url::parse(raw).map_err(|_| invalid())?;
    if url.scheme() != "https" {
        return Err(invalid());
    }
    let Some(host) = url.host_str() else {
        return Err(invalid());
    };
    let host_lc = host.to_ascii_lowercase();
    if host_lc != "mzstatic.com" && !host_lc.ends_with(".mzstatic.com") {
        return Err(invalid());
    }
    Ok(())
}

fn upscale_itunes_artwork(url: &str) -> String {
    if let Some(pos) = url.rfind('/') {
        let (prefix, tail) = url.split_at(pos + 1);
        if tail.contains("100x100") {
            return format!("{prefix}{}", tail.replace("100x100", "600x600"));
        }
    }
    url.to_owned()
}

fn normalize_candidates(items: Vec<ItunesItem>) -> Vec<MusicArtworkCandidate> {
    let mut seen_urls = HashSet::new();
    let mut out = Vec::new();
    for item in items {
        let Some(raw_url) = item.artwork_url100.filter(|u| !u.trim().is_empty()) else {
            continue;
        };
        let high_res = upscale_itunes_artwork(&raw_url);
        if validate_remote_artwork_url(&high_res).is_err() {
            continue;
        }
        if !seen_urls.insert(high_res.clone()) {
            continue;
        }
        let id = item
            .track_id
            .or(item.collection_id)
            .map(|n| format!("itunes:{n}"))
            .unwrap_or_else(|| format!("itunes:{}", out.len()));
        out.push(MusicArtworkCandidate {
            id,
            title: item.track_name,
            artist: item.artist_name,
            album: item.collection_name.filter(|s| !s.trim().is_empty()),
            artwork_url: high_res,
            preview_url: raw_url,
        });
        if out.len() >= MAX_CANDIDATES {
            break;
        }
    }
    out
}

fn network(error: impl std::fmt::Display) -> AppError {
    AppError::external("music:artwork_network", error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn upscale_and_host_allowlist_work() {
        let raw = "https://is1-ssl.mzstatic.com/image/thumb/Music/v4/aa/100x100bb.jpg";
        let hi = upscale_itunes_artwork(raw);
        assert_eq!(
            hi,
            "https://is1-ssl.mzstatic.com/image/thumb/Music/v4/aa/600x600bb.jpg"
        );
        assert!(validate_remote_artwork_url(&hi).is_ok());
        assert!(validate_remote_artwork_url("http://is1-ssl.mzstatic.com/a.jpg").is_err());
        assert!(validate_remote_artwork_url("https://example.com/a.jpg").is_err());
    }
}
