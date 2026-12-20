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

mod parse;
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

    fn get<T>(
        &self,
        path: &str,
        params: Vec<(&str, String)>,
        cookie: &str,
        decode: impl FnOnce(&Value) -> AppResult<T>,
    ) -> AppResult<T> {
        let mut url =
            url::Url::parse(&format!("https://api.bilibili.com{path}")).map_err(|_| invalid())?;
        url.query_pairs_mut().extend_pairs(params);
        let mut log = self.0.diagnostics.begin("music", "bilibili", path);
        let mut context = OperationContext::new("music", "bilibili", path);
        context.operation_id = log.as_ref().map(|l| l.id().to_owned());
        let mut request = self
            .0
            .client
            .get(url.clone())
            .header("Referer", REFERER)
            .header("Accept", "application/json");
        if !cookie.is_empty() {
            request = request.header("Cookie", cookie);
        }
        if let Some(log) = &mut log {
            let mut headers = vec![
                ("Referer".into(), REFERER.as_bytes().to_vec()),
                ("User-Agent".into(), USER_AGENT.as_bytes().to_vec()),
                ("Accept".into(), b"application/json".to_vec()),
            ];
            if !cookie.is_empty() {
                log.add_secret(cookie);
                headers.push(("Cookie".into(), cookie.as_bytes().to_vec()));
            }
            log.http_request("GET", url.as_str(), headers, &[]);
        }
        let result = (|| {
            let mut response = request.send().map_err(|e| {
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
            let value = serde_json::from_slice::<Value>(&bytes);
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
            let value = value.map_err(|_| invalid_response())?;
            // Anonymous navigation includes public metadata with a signed-out status.
            if !(path == "/x/web-interface/nav" && value["code"].as_i64() == Some(-101)) {
                check(&value)?;
            }
            decode(&value)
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
        let (b3, b4) = self.get("/x/frontend/finger/spi", vec![], "", |spi| {
            Ok((
                parse::string(&spi["data"], "b_3"),
                parse::string(&spi["data"], "b_4"),
            ))
        })?;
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
        let key = self.get("/x/web-interface/nav", vec![], &cookie, |nav| {
            wbi::mixin(
                &parse::string(&nav["data"]["wbi_img"], "img_url"),
                &parse::string(&nav["data"]["wbi_img"], "sub_url"),
            )
        })?;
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
                |response| Ok(response["data"].clone()),
            );
            if attempt == 0
                && value.as_ref().is_err_and(|error| {
                    error.code == "music:source"
                        && error
                            .args
                            .get("sourceCode")
                            .is_some_and(|code| code == "-403")
                })
            {
                *self.0.identity.lock() = None;
                continue;
            }
            return value;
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
        self.get(
            "/x/web-interface/ranking/v2",
            vec![("rid", "1003".into()), ("type", "all".into())],
            "",
            |value| recommendations(&value["data"]["list"]),
        )
    }

    pub(crate) fn related(&self, id: &str) -> AppResult<MusicPage> {
        parse::video_id(id)?;
        self.get(
            "/x/web-interface/archive/related",
            vec![("bvid", id.into())],
            "",
            |value| recommendations(&value["data"]),
        )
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

fn invalid_response() -> AppError {
    AppError::external("music:response", "Invalid Bilibili response")
}

fn recommendations(list: &Value) -> AppResult<MusicPage> {
    let rows = list.as_array().ok_or_else(invalid_response)?;
    let tracks = parse::list(list);
    if !rows.is_empty() && tracks.is_empty() {
        return Err(invalid_response());
    }
    Ok(MusicPage {
        tracks,
        page: 1,
        has_more: false,
        remote_error: None,
    })
}

fn check(value: &Value) -> AppResult<()> {
    match value["code"].as_i64() {
        Some(0) => Ok(()),
        Some(code) => Err(
            AppError::external("music:source", "Bilibili request rejected")
                .with_arg("sourceCode", code),
        ),
        None => Err(invalid_response()),
    }
}

pub(crate) fn network(error: reqwest::Error) -> AppError {
    AppError::external("music:network", error.without_url().to_string())
}

#[cfg(test)]
#[path = "bilibili_tests.rs"]
mod tests;
