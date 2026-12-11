use super::{invalid, model::*, repository::validate_track};
use crate::core::{
    activity::{ActivitySink, OperationContext},
    diagnostics::{DiagnosticBodyEnd, Diagnostics},
};
use crate::error::{AppError, AppResult};
use parking_lot::Mutex;
use reqwest::blocking::Client;
use serde_json::Value;
use std::{
    io::Read,
    sync::Arc,
    time::{Duration, Instant},
};

#[path = "bilibili_parse.rs"]
mod parse;
#[path = "wbi.rs"]
mod wbi;

pub(crate) const REFERER: &str = "https://www.bilibili.com/";
pub(crate) const USER_AGENT: &str = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

#[derive(Clone)]
pub(crate) struct Bilibili(Arc<Inner>);

struct Inner {
    client: Client,
    identity: Mutex<Option<Identity>>,
    diagnostics: Arc<Diagnostics>,
    activity: Arc<dyn ActivitySink>,
}

#[derive(Clone)]
struct Identity {
    cookie: String,
    key: String,
    fetched: Instant,
}

impl Bilibili {
    pub(crate) fn new(
        diagnostics: Arc<Diagnostics>,
        activity: Arc<dyn ActivitySink>,
    ) -> AppResult<Self> {
        let client = Client::builder()
            .user_agent(USER_AGENT)
            .connect_timeout(Duration::from_secs(6))
            .timeout(Duration::from_secs(15))
            .redirect(reqwest::redirect::Policy::limited(3))
            .build()
            .map_err(network)?;
        Ok(Self(Arc::new(Inner {
            client,
            identity: Mutex::new(None),
            diagnostics,
            activity,
        })))
    }

    fn get(&self, path: &str, params: Vec<(&str, String)>, cookie: &str) -> AppResult<Value> {
        let mut url =
            url::Url::parse(&format!("https://api.bilibili.com{path}")).map_err(|_| invalid())?;
        url.query_pairs_mut().extend_pairs(params);
        let mut log = self.0.diagnostics.begin("music", "bilibili", path);
        let mut context = OperationContext::new("music", "bilibili", path);
        context.operation_id = log.as_ref().map(|l| l.id().to_owned());
        if let Some(log) = &mut log {
            log.add_secret(cookie);
            let headers = vec![
                ("Referer".into(), REFERER.as_bytes().to_vec()),
                ("User-Agent".into(), USER_AGENT.as_bytes().to_vec()),
                ("Cookie".into(), cookie.as_bytes().to_vec()),
            ];
            log.http_request("GET", url.as_str(), headers, &[]);
        }
        let result = (|| {
            let mut response = self
                .0
                .client
                .get(url)
                .header("Referer", REFERER)
                .header("Cookie", cookie)
                .send()
                .map_err(|e| {
                    if let Some(log) = &mut log {
                        log.transport_error(&e);
                    }
                    network(e)
                })?;
            if let Some(log) = &mut log {
                log.http_response(
                    response.status().as_u16(),
                    response
                        .headers()
                        .iter()
                        .map(|(k, v)| (k.as_str().into(), v.as_bytes().to_vec()))
                        .collect::<Vec<_>>(),
                );
            }
            let status = response.status();
            let mut bytes = Vec::new();
            response
                .by_ref()
                .take(2 * 1024 * 1024 + 1)
                .read_to_end(&mut bytes)?;
            if bytes.len() > 2 * 1024 * 1024 {
                return Err(AppError::external(
                    "music:response",
                    "Music API response exceeds limit",
                ));
            }
            let value: AppResult<Value> = serde_json::from_slice(&bytes).map_err(AppError::from);
            if let Some(log) = &mut log {
                // Register transient URLs before the raw response reaches the bounded log buffer.
                if let Ok(value) = &value {
                    parse::secrets(value, log);
                }
                log.response_bytes(&bytes);
                log.response_end(DiagnosticBodyEnd::Complete);
            }
            if !status.is_success() {
                return Err(AppError::external("music:http", "Music API HTTP failure")
                    .with_arg("status", status.as_u16()));
            }
            value
        })();
        if let Some(log) = &mut log {
            log.finish(result.as_ref().err());
        }
        if let Err(error) = self.0.activity.record(&context, result.as_ref().err()) {
            crate::runtime_log!("Music activity log failed: {}", error.code);
        }
        result
    }

    fn identity(&self) -> AppResult<Identity> {
        let mut cached = self.0.identity.lock();
        if let Some(identity) = cached
            .as_ref()
            .filter(|v| v.fetched.elapsed() < Duration::from_secs(3600))
        {
            return Ok(identity.clone());
        }
        let spi = self.get("/x/frontend/finger/spi", vec![], "")?;
        check(&spi)?;
        let b3 = parse::string(&spi["data"], "b_3");
        let b4 = parse::string(&spi["data"], "b_4");
        if b3.is_empty()
            || ![&b3, &b4].iter().all(|v| {
                v.len() <= 2048
                    && v.bytes()
                        .all(|b| (0x21..=0x7e).contains(&b) && !b"\",;\\".contains(&b))
            })
        {
            return Err(invalid());
        }
        let cookie = format!("buvid3={b3}; buvid4={b4}");
        let nav = self.get("/x/web-interface/nav", vec![], &cookie)?;
        let key = wbi::mixin(
            &parse::string(&nav["data"]["wbi_img"], "img_url"),
            &parse::string(&nav["data"]["wbi_img"], "sub_url"),
        )?;
        let identity = Identity {
            cookie,
            key,
            fetched: Instant::now(),
        };
        *cached = Some(identity.clone());
        Ok(identity)
    }

    fn signed(&self, path: &str, params: Vec<(&str, String)>) -> AppResult<Value> {
        for attempt in 0..2 {
            let identity = self.identity()?;
            let signed = wbi::sign(
                params.clone(),
                &identity.key,
                crate::storage::now_ms() / 1000,
            );
            let value = self.get(
                path,
                signed
                    .iter()
                    .map(|(k, v)| (k.as_str(), v.clone()))
                    .collect(),
                &identity.cookie,
            )?;
            if value["code"].as_i64() == Some(-403) && attempt == 0 {
                *self.0.identity.lock() = None;
                continue;
            }
            check(&value)?;
            return Ok(value["data"].clone());
        }
        Err(invalid())
    }

    pub(crate) fn search(&self, keyword: &str, page: u32) -> AppResult<MusicPage> {
        if keyword.trim().is_empty() || keyword.len() > 300 || !(1..=1000).contains(&page) {
            return Err(invalid());
        }
        let data = self.signed(
            "/x/web-interface/wbi/search/type",
            vec![
                ("search_type", "video".into()),
                ("keyword", keyword.trim().into()),
                ("page", page.to_string()),
                ("page_size", "20".into()),
            ],
        )?;
        let tracks = parse::list(&data["result"]);
        let has_more = data["numPages"]
            .as_u64()
            .is_some_and(|total| u64::from(page) < total);
        Ok(MusicPage {
            tracks,
            page,
            has_more,
            remote_error: None,
        })
    }

    pub(crate) fn popular(&self) -> AppResult<MusicPage> {
        let value = self.get(
            "/x/web-interface/ranking/v2",
            vec![("rid", "1003".into()), ("type", "all".into())],
            "",
        )?;
        check(&value)?;
        Ok(MusicPage {
            tracks: parse::list(&value["data"]["list"]),
            page: 1,
            has_more: false,
            remote_error: None,
        })
    }

    pub(crate) fn related(&self, id: &str) -> AppResult<MusicPage> {
        parse::video_id(id)?;
        let value = self.get(
            "/x/web-interface/archive/related",
            vec![("bvid", id.into())],
            "",
        )?;
        check(&value)?;
        Ok(MusicPage {
            tracks: parse::list(&value["data"]),
            page: 1,
            has_more: false,
            remote_error: None,
        })
    }

    pub(crate) fn parts(&self, id: &str) -> AppResult<Vec<MusicTrack>> {
        parse::video_id(id)?;
        let data = self.signed("/x/web-interface/wbi/view", vec![("bvid", id.into())])?;
        let base = parse::track(&data).ok_or_else(invalid)?;
        let pages = data["pages"].as_array().ok_or_else(invalid)?;
        pages
            .iter()
            .take(1000)
            .map(|page| {
                let mut track = base.clone();
                track.part_id = page["cid"].as_u64().ok_or_else(invalid)?.to_string();
                track.page = page["page"]
                    .as_u64()
                    .and_then(|v| u32::try_from(v).ok())
                    .ok_or_else(invalid)?;
                track.duration_seconds = page["duration"].as_f64().unwrap_or(0.0);
                if pages.len() > 1 {
                    track.title = parse::clean(&parse::string(page, "part"));
                }
                validate_track(&track)?;
                Ok(track)
            })
            .collect()
    }

    pub(crate) fn resolve(&self, track: &MusicTrack) -> AppResult<(MusicTrack, MusicStream)> {
        validate_track(track)?;
        let track = self
            .parts(&track.video_id)?
            .into_iter()
            .find(|p| p.page == track.page)
            .ok_or_else(invalid)?;
        let data = self.signed(
            "/x/player/wbi/playurl",
            vec![
                ("bvid", track.video_id.clone()),
                ("cid", track.part_id.clone()),
                ("fnval", "16".into()),
                ("fnver", "0".into()),
                ("fourk", "1".into()),
            ],
        )?;
        Ok((track, parse::stream(&data)?))
    }
}

fn check(value: &Value) -> AppResult<()> {
    match value["code"].as_i64() {
        Some(0) => Ok(()),
        Some(code) => Err(
            AppError::external("music:source", "Bilibili request rejected")
                .with_arg("sourceCode", code),
        ),
        None => Err(AppError::external(
            "music:response",
            "Invalid Bilibili response",
        )),
    }
}

pub(crate) fn network(error: reqwest::Error) -> AppError {
    AppError::external("music:network", error.without_url().to_string())
}

#[cfg(test)]
#[path = "bilibili_tests.rs"]
mod tests;
