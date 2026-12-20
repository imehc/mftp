use super::super::model::MusicArtworkCandidate;
use super::artwork_search::{upscale_itunes_artwork, validate_remote_artwork_url, ItunesItem};
use std::{cmp::Ordering, collections::HashMap};

pub(super) const MAX_CANDIDATES: usize = 8;
pub(super) const STRONG_MATCH_SCORE: i32 = 85;
const MIN_CANDIDATE_SCORE: i32 = 15;

#[derive(Clone, Copy)]
pub(super) struct Storefront {
    pub(super) country: &'static str,
    pub(super) lang: Option<&'static str>,
}

pub(super) fn select_storefronts(title: &str, artist: &str) -> Vec<Storefront> {
    let combined = format!("{title} {artist}");
    let has_kana = combined
        .chars()
        .any(|c| ('\u{3040}'..='\u{30FF}').contains(&c));
    let has_hangul = combined
        .chars()
        .any(|c| ('\u{AC00}'..='\u{D7AF}').contains(&c));
    let has_han = combined
        .chars()
        .any(|c| ('\u{4E00}'..='\u{9FFF}').contains(&c) || ('\u{3400}'..='\u{4DBF}').contains(&c));

    if has_kana {
        vec![
            Storefront {
                country: "JP",
                lang: Some("ja_jp"),
            },
            Storefront {
                country: "US",
                lang: None,
            },
        ]
    } else if has_hangul {
        vec![
            Storefront {
                country: "KR",
                lang: None,
            },
            Storefront {
                country: "US",
                lang: None,
            },
        ]
    } else if has_han {
        vec![
            Storefront {
                country: "CN",
                lang: Some("zh_cn"),
            },
            Storefront {
                country: "HK",
                lang: Some("zh_cn"),
            },
            Storefront {
                country: "US",
                lang: None,
            },
        ]
    } else {
        vec![Storefront {
            country: "US",
            lang: None,
        }]
    }
}

pub(super) fn prepare_query(raw_title: &str, raw_artist: &str) -> (String, String) {
    let cleaned_title = strip_video_noise(raw_title);
    let base_title = if cleaned_title.is_empty() {
        raw_title.trim().to_owned()
    } else {
        cleaned_title
    };
    let clean_artist = raw_artist.trim().to_owned();
    if !clean_artist.is_empty() {
        return (base_title, clean_artist);
    }
    for sep in [" - ", " — ", " – "] {
        if let Some((left, right)) = base_title.split_once(sep) {
            let artist_part = left.trim();
            let title_part = right.trim();
            if !artist_part.is_empty() && !title_part.is_empty() {
                return (title_part.to_owned(), artist_part.to_owned());
            }
        }
    }
    (base_title, String::new())
}

fn strip_video_noise(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut depth_bracket = 0u32;
    for ch in input.chars() {
        match ch {
            '【' | '[' | '「' | '『' => depth_bracket += 1,
            '】' | ']' | '」' | '』' => {
                depth_bracket = depth_bracket.saturating_sub(1);
                out.push(' ');
            }
            '《' | '》' => out.push(' '),
            _ if depth_bracket == 0 => out.push(ch),
            _ => {}
        }
    }
    // Strip parenthetical video tags such as "(Official MV)" or "（完整版）".
    let mut cleaned = String::with_capacity(out.len());
    let mut chars = out.chars().peekable();
    while let Some(ch) = chars.next() {
        if ch == '(' || ch == '（' {
            let close = if ch == '(' { ')' } else { '）' };
            let mut inner = String::new();
            let mut closed = false;
            for next in chars.by_ref() {
                if next == close {
                    closed = true;
                    break;
                }
                inner.push(next);
            }
            if !closed || !is_video_noise_tag(&inner) {
                cleaned.push(ch);
                cleaned.push_str(&inner);
                if closed {
                    cleaned.push(close);
                }
            } else {
                cleaned.push(' ');
            }
        } else {
            cleaned.push(ch);
        }
    }
    cleaned.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn is_video_noise_tag(tag: &str) -> bool {
    let lc = tag.to_lowercase();
    [
        "mv",
        "official",
        "audio",
        "lyrics",
        "lyric",
        "hi-res",
        "hires",
        "flac",
        "4k",
        "60fps",
        "完整版",
        "无损",
        "纯享",
        "高清",
        "官方",
        "动态歌词",
    ]
    .iter()
    .any(|kw| lc.contains(kw))
}

fn normalize_key(value: &str) -> String {
    value
        .to_lowercase()
        .chars()
        .filter(|c| c.is_alphanumeric())
        .collect()
}

fn strip_edition_suffix(value: &str) -> &str {
    let trimmed = value.trim();
    for suffix in [" - Single", " - EP", " - single", " - ep"] {
        if let Some(stripped) = trimmed.strip_suffix(suffix) {
            return stripped.trim();
        }
    }
    if let Some((head, _)) = trimmed.split_once('(') {
        if !head.trim().is_empty() {
            return head.trim();
        }
    }
    if let Some((head, _)) = trimmed.split_once('（') {
        if !head.trim().is_empty() {
            return head.trim();
        }
    }
    trimmed
}

fn contains_any(text_lc: &str, keywords: &[&str]) -> bool {
    keywords.iter().any(|kw| text_lc.contains(kw))
}

fn release_year(raw: Option<&str>) -> u16 {
    raw.and_then(|s| s.get(..4))
        .and_then(|y| y.parse::<u16>().ok())
        .unwrap_or(9999)
}

fn score_item(item: &ItunesItem, raw_query_lc: &str, title_key: &str, artist_key: &str) -> i32 {
    let is_album_entity =
        item.wrapper_type.as_deref() == Some("collection") || item.track_name.trim().is_empty();
    let album_name = item.collection_name.as_deref().unwrap_or("").trim();
    let track_name = item.track_name.trim();
    let artist_name = item.artist_name.trim();

    let album_key = normalize_key(album_name);
    let album_base_key = normalize_key(strip_edition_suffix(album_name));
    let track_key = normalize_key(track_name);
    let track_base_key = normalize_key(strip_edition_suffix(track_name));
    let cand_artist_key = normalize_key(artist_name);

    let mut score = 0i32;

    if !title_key.is_empty() {
        if is_album_entity {
            if album_key == title_key {
                score += 85;
            } else if album_base_key == title_key {
                score += 75;
            } else if !album_key.is_empty()
                && (album_key.contains(title_key) || title_key.contains(&album_key))
            {
                score += 45;
            } else {
                score -= 20;
            }
        } else {
            if track_key == title_key {
                score += 80;
            } else if track_base_key == title_key {
                score += 70;
            } else if !track_key.is_empty()
                && (track_key.contains(title_key) || title_key.contains(&track_key))
            {
                score += 40;
            } else if !album_base_key.is_empty() && album_base_key == title_key {
                score += 35;
            } else {
                score -= 40;
            }
            if !album_base_key.is_empty() && album_base_key == title_key {
                score += 15;
            }
        }
    }

    if !artist_key.is_empty() {
        if cand_artist_key == artist_key {
            score += 80;
        } else if !cand_artist_key.is_empty()
            && (cand_artist_key.contains(artist_key) || artist_key.contains(&cand_artist_key))
        {
            score += 50;
        } else {
            score -= 65;
        }
    }

    let combined_lc = format!("{track_name} {album_name} {artist_name}").to_lowercase();
    let album_lc = album_name.to_lowercase();
    let artist_lc = artist_name.to_lowercase();

    const COMPILATION_KEYWORDS: &[&str] = &[
        "various artists",
        "群星",
        "精选",
        "合集",
        "金曲",
        "热歌",
        "抖音",
        "tiktok",
        "greatest hits",
        "best of",
        "anthology",
        "top 100",
        "playlist",
        "compilation",
        "hits ",
        " hits",
    ];
    const DERIVATIVE_KEYWORDS: &[&str] = &[
        "karaoke",
        "instrumental",
        "piano",
        "lofi",
        "lo-fi",
        "8-bit",
        "music box",
        "lullaby",
        "tribute",
        "cover",
        "remix",
        "伴奏",
        "纯音乐",
        "翻唱",
        "钢琴",
        "八音盒",
        "铃声",
        "dj版",
        "dj ",
        " dj",
    ];
    const LIVE_KEYWORDS: &[&str] = &["live", "concert", "unplugged", "现场", "演唱会", "音乐会"];

    let is_compilation = contains_any(&album_lc, COMPILATION_KEYWORDS)
        || contains_any(&artist_lc, &["various artists", "群星"]);
    let is_derivative = contains_any(&combined_lc, DERIVATIVE_KEYWORDS)
        && !contains_any(raw_query_lc, DERIVATIVE_KEYWORDS);
    let is_live =
        contains_any(&combined_lc, LIVE_KEYWORDS) && !contains_any(raw_query_lc, LIVE_KEYWORDS);
    let is_single_or_ep = album_lc.ends_with("- single")
        || album_lc.ends_with("- ep")
        || item.track_count.is_some_and(|c| c <= 2);

    if is_compilation {
        score -= 55;
    }
    if is_derivative {
        score -= 75;
    }
    if is_live {
        score -= 25;
    }

    // Prioritize official full studio album pages/releases over singles and compilations.
    if !is_compilation && !is_derivative && !is_single_or_ep {
        let is_official_album = item.collection_type.as_deref() == Some("Album")
            || item.track_count.is_some_and(|c| c >= 4);
        if is_official_album {
            score += 35;
        }
        if is_album_entity {
            score += 20;
        }
    } else if is_single_or_ep && !is_compilation && !is_derivative {
        score += 5;
    }

    score
}

pub(super) fn rank_candidates(
    items: &[ItunesItem],
    raw_title: &str,
    query_title: &str,
    query_artist: &str,
) -> Vec<(i32, MusicArtworkCandidate)> {
    let raw_query_lc = format!("{raw_title} {query_artist}").to_lowercase();
    let title_key = normalize_key(query_title);
    let artist_key = normalize_key(query_artist);

    let mut best_by_key: HashMap<String, (i32, u16, MusicArtworkCandidate)> = HashMap::new();

    for (idx, item) in items.iter().enumerate() {
        let Some(raw_url) = item
            .artwork_url100
            .as_deref()
            .map(str::trim)
            .filter(|u| !u.is_empty())
        else {
            continue;
        };
        let high_res = upscale_itunes_artwork(raw_url);
        if validate_remote_artwork_url(&high_res).is_err() {
            continue;
        }
        let score = score_item(item, &raw_query_lc, &title_key, &artist_key);
        let year = release_year(item.release_date.as_deref());
        let album = item
            .collection_name
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_owned);
        let title = if item.track_name.trim().is_empty() {
            album.clone().unwrap_or_default()
        } else {
            item.track_name.trim().to_owned()
        };
        let id = item
            .collection_id
            .map(|n| format!("itunes:album:{n}"))
            .or_else(|| item.track_id.map(|n| format!("itunes:track:{n}")))
            .unwrap_or_else(|| format!("itunes:{idx}"));
        let candidate = MusicArtworkCandidate {
            id,
            title,
            artist: item.artist_name.trim().to_owned(),
            album,
            artwork_url: high_res.clone(),
            preview_url: raw_url.to_owned(),
        };
        let dedup_key = item
            .collection_id
            .map(|n| format!("col:{n}"))
            .unwrap_or(high_res);

        match best_by_key.get(&dedup_key) {
            Some((existing_score, existing_year, _))
                if (*existing_score, std::cmp::Reverse(*existing_year))
                    >= (score, std::cmp::Reverse(year)) => {}
            _ => {
                best_by_key.insert(dedup_key, (score, year, candidate));
            }
        }
    }

    // Also deduplicate identical artwork URLs across different collection IDs.
    let mut by_url: HashMap<String, (i32, u16, MusicArtworkCandidate)> = HashMap::new();
    for entry in best_by_key.into_values() {
        let url_key = entry.2.artwork_url.clone();
        match by_url.get(&url_key) {
            Some((existing_score, existing_year, _))
                if (*existing_score, std::cmp::Reverse(*existing_year))
                    >= (entry.0, std::cmp::Reverse(entry.1)) => {}
            _ => {
                by_url.insert(url_key, entry);
            }
        }
    }

    let mut ranked: Vec<(i32, u16, MusicArtworkCandidate)> = by_url.into_values().collect();
    ranked.sort_by(|a, b| match b.0.cmp(&a.0) {
        Ordering::Equal => match a.1.cmp(&b.1) {
            Ordering::Equal => a.2.id.cmp(&b.2.id),
            other => other,
        },
        other => other,
    });

    let filtered: Vec<(i32, MusicArtworkCandidate)> = ranked
        .iter()
        .filter(|(score, _, _)| *score >= MIN_CANDIDATE_SCORE)
        .take(MAX_CANDIDATES)
        .map(|(score, _, c)| (*score, c.clone()))
        .collect();
    if !filtered.is_empty() {
        return filtered;
    }

    ranked
        .into_iter()
        .filter(|(score, _, _)| *score > -20)
        .take(MAX_CANDIDATES)
        .map(|(score, _, c)| (score, c))
        .collect()
}
