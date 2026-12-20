use super::*;
use crate::modules::music::assets::artwork_rank::{prepare_query, rank_candidates};

#[allow(clippy::too_many_arguments)]
fn item(
    wrapper_type: &str,
    collection_id: i64,
    track_name: &str,
    artist_name: &str,
    collection_name: &str,
    track_count: u32,
    release_date: &str,
    artwork_id: &str,
) -> ItunesItem {
    ItunesItem {
        wrapper_type: Some(wrapper_type.into()),
        collection_type: Some("Album".into()),
        track_id: (wrapper_type == "track").then_some(collection_id * 10),
        collection_id: Some(collection_id),
        track_name: track_name.into(),
        artist_name: artist_name.into(),
        collection_name: Some(collection_name.into()),
        track_count: Some(track_count),
        release_date: Some(release_date.into()),
        artwork_url100: Some(format!(
            "https://is1-ssl.mzstatic.com/image/thumb/Music/v4/{artwork_id}/100x100bb.jpg"
        )),
    }
}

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

#[test]
fn prepare_query_strips_bilibili_noise_and_splits_artist_title() {
    assert_eq!(
        prepare_query("【Hi-Res无损】周杰伦 - 晴天 (官方完整版MV)", ""),
        ("晴天".into(), "周杰伦".into())
    );
    assert_eq!(
        prepare_query("晴天 (Live)", "周杰伦"),
        ("晴天 (Live)".into(), "周杰伦".into())
    );
}

#[test]
fn ranking_prioritizes_official_album_over_compilation_cover_and_single() {
    let items = vec![
        item(
            "track",
            1,
            "晴天 (钢琴版)",
            "钢琴轻音乐",
            "抖音热歌合集",
            30,
            "2023-01-01T00:00:00Z",
            "aa",
        ),
        item(
            "track",
            2,
            "晴天 (Live)",
            "周杰伦",
            "地表最强世界巡回演唱会 (Live)",
            20,
            "2019-11-01T00:00:00Z",
            "bb",
        ),
        item(
            "track",
            3,
            "晴天",
            "周杰伦",
            "晴天 - Single",
            1,
            "2003-07-31T00:00:00Z",
            "cc",
        ),
        item(
            "track",
            4,
            "晴天",
            "周杰伦",
            "叶惠美",
            11,
            "2003-07-31T00:00:00Z",
            "dd",
        ),
    ];

    let ranked = rank_candidates(&items, "晴天", "晴天", "周杰伦");
    assert!(!ranked.is_empty());
    assert_eq!(ranked[0].1.album.as_deref(), Some("叶惠美"));
    assert_eq!(ranked[1].1.album.as_deref(), Some("晴天 - Single"));
    // Unrelated piano/compilation cover should be filtered out.
    assert!(ranked.iter().all(|(_, c)| c.artist == "周杰伦"));
}

#[test]
fn ranking_prefers_direct_album_page_for_title_track_or_album_name() {
    let items = vec![
        item(
            "track",
            10,
            "七里香",
            "周杰伦",
            "七里香 - Single",
            1,
            "2004-08-03T00:00:00Z",
            "ee",
        ),
        item(
            "collection",
            11,
            "",
            "周杰伦",
            "七里香",
            10,
            "2004-08-03T00:00:00Z",
            "ff",
        ),
    ];

    let ranked = rank_candidates(&items, "七里香", "七里香", "周杰伦");
    assert_eq!(ranked.len(), 2);
    assert_eq!(ranked[0].1.id, "itunes:album:11");
    assert_eq!(ranked[0].1.title, "七里香");
    assert_eq!(ranked[0].1.album.as_deref(), Some("七里香"));
}
