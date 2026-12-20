use super::super::{invalid, model::MusicArtworkCandidate};
use super::artwork_rank::{
    prepare_query, rank_candidates, select_storefronts, Storefront, STRONG_MATCH_SCORE,
};
use crate::core::{
    activity::{ActivitySink, OperationContext},
    diagnostics::{DiagnosticBodyEnd, Diagnostics},
};
use crate::error::{AppError, AppResult};
use reqwest::blocking::Client;
use serde::Deserialize;
use std::{io::Read, sync::Arc, time::Duration};
use url::Url;

const ITUNES_SEARCH_URL: &str = "https://itunes.apple.com/search";
const CLIENT_USER_AGENT: &str = "mftp-client/0.2 (https://github.com/imehc/mftp)";
const MAX_SEARCH_BYTES: u64 = 1024 * 1024;
const MAX_IMAGE_BYTES: u64 = 5 * 1024 * 1024;

#[derive(Debug, Deserialize)]
struct ItunesResponse {
    #[serde(default)]
    results: Vec<ItunesItem>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct ItunesItem {
    #[serde(default)]
    pub(super) wrapper_type: Option<String>,
    #[serde(default)]
    pub(super) collection_type: Option<String>,
    #[serde(default)]
    pub(super) track_id: Option<i64>,
    #[serde(default)]
    pub(super) collection_id: Option<i64>,
    #[serde(default)]
    pub(super) track_name: String,
    #[serde(default)]
    pub(super) artist_name: String,
    #[serde(default)]
    pub(super) collection_name: Option<String>,
    #[serde(default)]
    pub(super) track_count: Option<u32>,
    #[serde(default)]
    pub(super) release_date: Option<String>,
    #[serde(default)]
    pub(super) artwork_url100: Option<String>,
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

    fn fetch_itunes(
        &self,
        term: &str,
        entity: &str,
        limit: u32,
        storefront: Storefront,
    ) -> AppResult<Vec<ItunesItem>> {
        let mut url = Url::parse(ITUNES_SEARCH_URL).map_err(|_| invalid())?;
        {
            let mut pairs = url.query_pairs_mut();
            pairs
                .append_pair("term", term)
                .append_pair("media", "music")
                .append_pair("entity", entity)
                .append_pair("country", storefront.country)
                .append_pair("limit", &limit.to_string());
            if let Some(lang) = storefront.lang {
                pairs.append_pair("lang", lang);
            }
        }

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
        let result = (|| -> AppResult<Vec<ItunesItem>> {
            let mut response = self.client.get(url).send().map_err(|err| {
                if let Some(log) = &mut log {
                    log.transport_error(&err);
                }
                network(err.without_url())
            })?;
            let status = response.status();
            let headers = crate::core::diagnostics::headers_to_pairs(response.headers());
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
            Ok(parsed.results)
        })();
        if let Some(mut log) = log {
            log.finish(result.as_ref().err());
        }
        let _ = self.activity.record(&context, result.as_ref().err());
        result
    }

    pub(crate) fn search(
        &self,
        title: &str,
        artist: &str,
    ) -> AppResult<Vec<MusicArtworkCandidate>> {
        let raw_title = title.trim();
        let raw_artist = artist.trim();
        if raw_title.is_empty() || raw_title.chars().count() > 160 {
            return Err(invalid());
        }
        if raw_artist.chars().count() > 160 {
            return Err(invalid());
        }

        let (query_title, query_artist) = prepare_query(raw_title, raw_artist);
        let term = if query_artist.is_empty() {
            query_title.clone()
        } else {
            format!("{query_title} {query_artist}")
        };

        let storefronts = select_storefronts(&query_title, &query_artist);
        let mut collected = Vec::new();
        let mut last_error: Option<AppError> = None;

        for (index, storefront) in storefronts.iter().copied().enumerate() {
            let mut batch_ok = false;
            match self.fetch_itunes(&term, "album", 10, storefront) {
                Ok(items) => {
                    batch_ok = true;
                    collected.extend(items);
                }
                Err(error) => last_error = Some(error),
            }
            match self.fetch_itunes(&term, "song", 25, storefront) {
                Ok(items) => {
                    batch_ok = true;
                    collected.extend(items);
                }
                Err(error) => last_error = Some(error),
            }
            if !batch_ok && index == 0 {
                continue;
            }
            let ranked = rank_candidates(&collected, raw_title, &query_title, &query_artist);
            if ranked
                .first()
                .is_some_and(|(score, _)| *score >= STRONG_MATCH_SCORE)
                && ranked.len() >= 2
            {
                return Ok(ranked.into_iter().map(|(_, item)| item).collect());
            }
        }

        if collected.is_empty() {
            if let Some(error) = last_error {
                return Err(error);
            }
        }
        Ok(
            rank_candidates(&collected, raw_title, &query_title, &query_artist)
                .into_iter()
                .map(|(_, item)| item)
                .collect(),
        )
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
                network(err.without_url())
            })?;
            let status = response.status();
            let headers = crate::core::diagnostics::headers_to_pairs(response.headers());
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

pub(super) fn upscale_itunes_artwork(url: &str) -> String {
    if let Some(pos) = url.rfind('/') {
        let (prefix, tail) = url.split_at(pos + 1);
        if tail.contains("100x100") {
            return format!("{prefix}{}", tail.replace("100x100", "600x600"));
        }
    }
    url.to_owned()
}

fn network(error: impl std::fmt::Display) -> AppError {
    AppError::external("music:artwork_network", error.to_string())
}

#[cfg(test)]
#[path = "artwork_search_tests.rs"]
mod tests;
