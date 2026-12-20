use super::*;
use crate::core::activity::OperationContext;

#[test]
fn recommendation_errors_are_distinct_from_an_empty_ranking() {
    let rejected = check(&serde_json::json!({"code": -352})).unwrap_err();
    assert_eq!(rejected.code, "music:source");
    assert_eq!(rejected.args["sourceCode"], "-352");
    for malformed in [Value::Null, serde_json::json!([{}])] {
        assert_eq!(
            recommendations(&malformed).expect_err("invalid list").code,
            "music:response"
        );
    }
    assert!(recommendations(&serde_json::json!([]))
        .expect("empty list")
        .tracks
        .is_empty());
}

struct NoActivity;
impl ActivitySink for NoActivity {
    fn record(&self, _: &OperationContext, _: Option<&AppError>) -> AppResult<()> {
        Ok(())
    }
}

#[test]
#[ignore = "Explicit network probe; no login, audio output, or persistent app data"]
fn anonymous_search_resolves_independent_aac_and_reads_bounded_range() {
    let source =
        Bilibili::new(Arc::new(Diagnostics::default()), Arc::new(NoActivity)).expect("source");
    let popular = source.popular().expect("popular");
    assert!(!popular.tracks.is_empty());
    let results = source.search("音乐", 1).expect("anonymous search");
    assert!(!results.tracks.is_empty());
    let track = &popular.tracks[0];
    let parts = source.parts(&track.video_id).expect("parts");
    assert!(!parts.is_empty());
    let (_, stream) = source.resolve(&parts[0]).expect("AAC stream");
    assert!(parse::safe_stream_url(&stream.url));
    let mut response = source
        .0
        .client
        .get(stream.url)
        .header("Referer", REFERER)
        .header("Range", "bytes=0-4095")
        .send()
        .expect("range response");
    assert_eq!(response.status(), reqwest::StatusCode::PARTIAL_CONTENT);
    let mut bytes = Vec::new();
    response
        .by_ref()
        .take(4097)
        .read_to_end(&mut bytes)
        .expect("range read");
    assert_eq!(bytes.len(), 4096);
    assert!(bytes.windows(4).any(|bytes| bytes == b"ftyp"));
    println!("Anonymous search, ranking, parts, AAC resolution and 4096-byte MP4 range passed");
}
