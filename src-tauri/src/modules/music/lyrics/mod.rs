pub(crate) mod repo;

use super::{
    invalid,
    model::{MusicLyricsCandidate, MusicLyricsSource},
};
use crate::core::{
    activity::{ActivitySink, OperationContext},
    diagnostics::{DiagnosticBodyEnd, Diagnostics},
};
use crate::error::{AppError, AppResult};
use reqwest::blocking::Client;
use serde::Deserialize;
use std::{cmp::Ordering, io::Read, sync::Arc, time::Duration};

const LRCLIB_BASE: &str = "https://lrclib.net/api";
const LRCLIB_USER_AGENT: &str = "mftp-client/0.2 (https://github.com/imehc/mftp)";
const MAX_RESPONSE_BYTES: u64 = 2 * 1024 * 1024;
const MAX_RESULTS: usize = 15;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LrclibItem {
    id: i64,
    #[serde(default)]
    track_name: String,
    #[serde(default)]
    artist_name: String,
    #[serde(default)]
    album_name: Option<String>,
    #[serde(default)]
    duration: Option<f64>,
    #[serde(default)]
    instrumental: bool,
    #[serde(default)]
    synced_lyrics: Option<String>,
    #[serde(default)]
    plain_lyrics: Option<String>,
}

pub(crate) struct LyricsClient {
    client: Client,
    diagnostics: Arc<Diagnostics>,
    activity: Arc<dyn ActivitySink>,
}

impl LyricsClient {
    pub(crate) fn new(
        diagnostics: Arc<Diagnostics>,
        activity: Arc<dyn ActivitySink>,
    ) -> AppResult<Self> {
        let client = Client::builder()
            .user_agent(LRCLIB_USER_AGENT)
            .connect_timeout(Duration::from_secs(6))
            .timeout(Duration::from_secs(12))
            .redirect(reqwest::redirect::Policy::limited(3))
            .build()
            .map_err(network)?;
        Ok(Self {
            client,
            diagnostics,
            activity,
        })
    }

    fn fetch_search(&self, params: Vec<(&str, String)>) -> AppResult<Vec<LrclibItem>> {
        let mut url = url::Url::parse(&format!("{LRCLIB_BASE}/search")).map_err(|_| invalid())?;
        url.query_pairs_mut().extend_pairs(params);
        let mut log = self
            .diagnostics
            .begin("music", "lyrics_search", "/api/search");
        let mut context = OperationContext::new("music", "lyrics_search", "lrclib.net");
        context.operation_id = log.as_ref().map(|l| l.id().to_owned());
        if let Some(log) = &mut log {
            let headers = vec![("User-Agent".into(), LRCLIB_USER_AGENT.as_bytes().to_vec())];
            log.http_request("GET", url.as_str(), headers, &[]);
        }
        let result = (|| -> AppResult<Vec<LrclibItem>> {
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
                .take(MAX_RESPONSE_BYTES + 1)
                .read_to_end(&mut body)
                .map_err(|err| {
                    if let Some(log) = &mut log {
                        log.transport_error(&err);
                    }
                    network(err)
                })?;
            if let Some(log) = &mut log {
                log.response_bytes(&body);
                log.response_end(if body.len() as u64 > MAX_RESPONSE_BYTES {
                    DiagnosticBodyEnd::Interrupted
                } else {
                    DiagnosticBodyEnd::Complete
                });
            }
            if !status.is_success() {
                return Err(AppError::external(
                    "music:lyrics_network",
                    format!("LRCLIB returned HTTP {}", status.as_u16()),
                ));
            }
            serde_json::from_slice::<Vec<LrclibItem>>(&body).map_err(|_| {
                AppError::external("music:lyrics_parse", "Invalid LRCLIB response format")
            })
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
        duration_seconds: Option<f64>,
    ) -> AppResult<Vec<MusicLyricsCandidate>> {
        let clean_title = title.trim();
        let clean_artist = artist.trim();
        if clean_title.is_empty() || clean_title.chars().count() > 160 {
            return Err(invalid());
        }
        if clean_artist.chars().count() > 160 {
            return Err(invalid());
        }
        let mut params = vec![("track_name", clean_title.to_owned())];
        if !clean_artist.is_empty() {
            params.push(("artist_name", clean_artist.to_owned()));
        }
        let mut raw = self.fetch_search(params)?;
        // If structured search with artist returned empty, broaden with free-text `q`.
        if raw.is_empty() && !clean_artist.is_empty() {
            raw = self.fetch_search(vec![("q", format!("{clean_title} {clean_artist}"))])?;
        }
        if raw.is_empty() {
            raw = self.fetch_search(vec![("q", clean_title.to_owned())])?;
        }
        Ok(rank_candidates(
            raw,
            clean_title,
            clean_artist,
            duration_seconds,
        ))
    }

    pub(crate) fn auto_match(
        &self,
        title: &str,
        artist: &str,
        duration_seconds: Option<f64>,
    ) -> AppResult<Option<MusicLyricsCandidate>> {
        let candidates = self.search(title, artist, duration_seconds)?;
        let title_lc = normalize_match_key(title);
        let picked = candidates.into_iter().find(|candidate| {
            let cand_title = normalize_match_key(&candidate.title);
            let title_ok = !title_lc.is_empty()
                && (cand_title == title_lc
                    || cand_title.contains(&title_lc)
                    || title_lc.contains(&cand_title));
            let duration_ok = match (duration_seconds, candidate.duration_seconds) {
                (Some(expected), Some(actual)) if expected > 1.0 && actual > 1.0 => {
                    (expected - actual).abs() <= 20.0
                }
                _ => true,
            };
            title_ok && duration_ok
        });
        Ok(picked)
    }
}

fn normalize_match_key(value: &str) -> String {
    value
        .to_lowercase()
        .chars()
        .filter(|c| !c.is_whitespace() && !c.is_ascii_punctuation())
        .collect()
}

fn score_candidate(
    item: &LrclibItem,
    title_key: &str,
    artist_key: &str,
    duration_seconds: Option<f64>,
) -> i32 {
    let mut score = 0i32;
    if item
        .synced_lyrics
        .as_deref()
        .is_some_and(|s| !s.trim().is_empty())
    {
        score += 100;
    }
    let cand_title = normalize_match_key(&item.track_name);
    if !title_key.is_empty() {
        if cand_title == title_key {
            score += 60;
        } else if cand_title.contains(title_key) || title_key.contains(&cand_title) {
            score += 30;
        }
    }
    if !artist_key.is_empty() {
        let cand_artist = normalize_match_key(&item.artist_name);
        if cand_artist == artist_key {
            score += 50;
        } else if cand_artist.contains(artist_key) || artist_key.contains(&cand_artist) {
            score += 25;
        }
    }
    if let (Some(expected), Some(actual)) = (duration_seconds, item.duration) {
        if expected > 1.0 && actual > 1.0 {
            let diff = (expected - actual).abs();
            if diff <= 3.0 {
                score += 40;
            } else if diff <= 8.0 {
                score += 20;
            } else if diff > 30.0 {
                score -= 30;
            }
        }
    }
    score
}

fn rank_candidates(
    items: Vec<LrclibItem>,
    title: &str,
    artist: &str,
    duration_seconds: Option<f64>,
) -> Vec<MusicLyricsCandidate> {
    let title_key = normalize_match_key(title);
    let artist_key = normalize_match_key(artist);
    let mut scored: Vec<(i32, MusicLyricsCandidate)> = items
        .into_iter()
        .filter(|item| !item.instrumental)
        .filter_map(|item| {
            let synced = item
                .synced_lyrics
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(str::to_owned);
            let plain = item
                .plain_lyrics
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(str::to_owned);
            if synced.is_none() && plain.is_none() {
                return None;
            }
            let score = score_candidate(&item, &title_key, &artist_key, duration_seconds);
            Some((
                score,
                MusicLyricsCandidate {
                    id: format!("lrclib:{}", item.id),
                    title: item.track_name,
                    artist: item.artist_name,
                    album: item.album_name.filter(|s| !s.trim().is_empty()),
                    duration_seconds: item.duration.filter(|d| d.is_finite() && *d > 0.0),
                    synced_lyrics: synced,
                    plain_lyrics: plain,
                    source: MusicLyricsSource::Lrclib,
                },
            ))
        })
        .collect();
    scored.sort_by(|a, b| match b.0.cmp(&a.0) {
        Ordering::Equal => a.1.id.cmp(&b.1.id),
        other => other,
    });
    scored
        .into_iter()
        .take(MAX_RESULTS)
        .map(|(_, c)| c)
        .collect()
}

fn network(error: impl std::fmt::Display) -> AppError {
    AppError::external("music:lyrics_network", error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ranking_prefers_synced_and_matching_duration_and_skips_instrumental() {
        let items = vec![
            LrclibItem {
                id: 1,
                track_name: "晴天".into(),
                artist_name: "周杰伦".into(),
                album_name: Some("叶惠美".into()),
                duration: Some(269.0),
                instrumental: true,
                synced_lyrics: Some("[00:10.00]inst".into()),
                plain_lyrics: None,
            },
            LrclibItem {
                id: 2,
                track_name: "晴天".into(),
                artist_name: "周杰伦".into(),
                album_name: None,
                duration: Some(269.0),
                instrumental: false,
                synced_lyrics: None,
                plain_lyrics: Some("故事的小黄花".into()),
            },
            LrclibItem {
                id: 3,
                track_name: "晴天".into(),
                artist_name: "周杰伦".into(),
                album_name: Some("叶惠美".into()),
                duration: Some(270.0),
                instrumental: false,
                synced_lyrics: Some("[00:28.00]故事的小黄花".into()),
                plain_lyrics: Some("故事的小黄花".into()),
            },
        ];
        let ranked = rank_candidates(items, "晴天", "周杰伦", Some(269.0));
        assert_eq!(ranked.len(), 2);
        assert_eq!(ranked[0].id, "lrclib:3");
        assert!(ranked[0].synced_lyrics.is_some());
    }
}
