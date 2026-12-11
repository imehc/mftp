use crate::modules::music::{invalid, model::*, repository::validate_track};
use crate::{
    core::diagnostics::DiagnosticRecorder,
    error::{AppError, AppResult},
};
use serde_json::Value;

pub(super) fn string(value: &Value, key: &str) -> String {
    value[key].as_str().unwrap_or("").to_owned()
}

pub(super) fn video_id(id: &str) -> AppResult<()> {
    if id.len() != 12 || !id.starts_with("BV") || !id.bytes().all(|b| b.is_ascii_alphanumeric()) {
        return Err(invalid());
    }
    Ok(())
}

pub(super) fn clean(value: &str) -> String {
    let mut inside = false;
    let stripped: String = value
        .chars()
        .filter(|c| match c {
            '<' => {
                inside = true;
                false
            }
            '>' => {
                inside = false;
                false
            }
            _ => !inside,
        })
        .collect();
    html_escape::decode_html_entities(&stripped)
        .trim()
        .to_owned()
}

pub(super) fn track(value: &Value) -> Option<MusicTrack> {
    let raw = string(value, "pic");
    let artwork_url = if raw.starts_with("//") {
        format!("https:{raw}")
    } else {
        raw.replace("http://", "https://")
    };
    let duration_seconds = value["duration"].as_f64().unwrap_or_else(|| {
        value["duration"]
            .as_str()
            .unwrap_or("")
            .split(':')
            .fold(0.0, |n, part| n * 60.0 + part.parse::<f64>().unwrap_or(0.0))
    });
    let track = MusicTrack {
        source: MusicSource::Bilibili,
        video_id: string(value, "bvid"),
        part_id: value["cid"]
            .as_u64()
            .map_or_else(String::new, |v| v.to_string()),
        title: clean(&string(value, "title")),
        creator: if value["owner"].is_object() {
            string(&value["owner"], "name")
        } else {
            string(value, "author")
        },
        artwork_url,
        duration_seconds,
        page: 1,
    };
    validate_track(&track).ok()?;
    Some(track)
}

pub(super) fn list(value: &Value) -> Vec<MusicTrack> {
    value
        .as_array()
        .map(|rows| rows.iter().take(100).filter_map(track).collect())
        .unwrap_or_default()
}

pub(crate) fn safe_stream_url(raw: &str) -> bool {
    url::Url::parse(raw).is_ok_and(|url| {
        url.scheme() == "https"
            && url.username().is_empty()
            && url.password().is_none()
            && url.host_str().is_some_and(|host| {
                ["bilivideo.com", "bilivideo.cn", "akamaized.net"]
                    .iter()
                    .any(|domain| host == *domain || host.ends_with(&format!(".{domain}")))
            })
    })
}

pub(super) fn stream(data: &Value) -> AppResult<MusicStream> {
    let audio = data["dash"]["audio"]
        .as_array()
        .and_then(|tracks| {
            tracks
                .iter()
                .filter(|t| string(t, "codecs").starts_with("mp4a"))
                .max_by_key(|t| t["bandwidth"].as_u64().unwrap_or(0))
        })
        .ok_or_else(|| {
            AppError::external(
                "music:unavailable",
                "No anonymous AAC audio stream available",
            )
        })?;
    let url = audio["baseUrl"]
        .as_str()
        .or_else(|| audio["base_url"].as_str())
        .ok_or_else(invalid)?
        .to_owned();
    if !safe_stream_url(&url) {
        return Err(invalid());
    }
    let backups = audio["backupUrl"]
        .as_array()
        .or_else(|| audio["backup_url"].as_array())
        .map(|values| {
            values
                .iter()
                .filter_map(Value::as_str)
                .filter(|v| safe_stream_url(v))
                .take(4)
                .map(str::to_owned)
                .collect()
        })
        .unwrap_or_default();
    let base = if audio["SegmentBase"].is_object() {
        &audio["SegmentBase"]
    } else {
        &audio["segment_base"]
    };
    Ok(MusicStream {
        url,
        backups,
        initialization: base["Initialization"]
            .as_str()
            .or_else(|| base["initialization"].as_str())
            .map(str::to_owned),
        index_range: base["indexRange"]
            .as_str()
            .or_else(|| base["index_range"].as_str())
            .map(str::to_owned),
        local_path: None,
    })
}

pub(super) fn secrets(value: &Value, log: &mut DiagnosticRecorder) {
    match value {
        Value::Object(map) => {
            for (key, value) in map {
                if [
                    "b_3",
                    "b_4",
                    "baseUrl",
                    "base_url",
                    "url",
                    "backupUrl",
                    "backup_url",
                ]
                .contains(&key.as_str())
                {
                    match value {
                        Value::String(s) => log.add_secret(s),
                        Value::Array(v) => {
                            for s in v.iter().filter_map(Value::as_str) {
                                log.add_secret(s);
                            }
                        }
                        _ => {}
                    }
                }
                secrets(value, log);
            }
        }
        Value::Array(values) => {
            for value in values {
                secrets(value, log);
            }
        }
        _ => {}
    }
}
