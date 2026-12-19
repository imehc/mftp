use super::*;

#[test]
fn fixed_timestamp_signature_matches_independent_md5() {
    let key = mixin(
        "https://i0.hdslb.com/bfs/wbi/7cd084941338484aae1ad9425b84077c.png",
        "https://i0.hdslb.com/bfs/wbi/4932caff0ff746eab6f01bf08b70ac45.png",
    )
    .expect("key");
    assert_eq!(key, "ea1db124af3c7062474693fa704f4ff8");
    let params = sign(
        vec![
            ("foo", "114".into()),
            ("bar", "514".into()),
            ("baz", "1919810".into()),
        ],
        &key,
        1702204169,
    );
    assert_eq!(params["w_rid"], "6149fdadf571698ca7e6a567265cd0ee");
}

#[test]
fn signing_encodes_spaces_and_filters_reserved_characters() {
    let a = sign(vec![("keyword", "a b!'()*音乐".into())], "abc", 1);
    let b = sign(vec![("keyword", "a b音乐".into())], "abc", 1);
    assert_eq!(a, b);
    assert_eq!(encode("a b"), "a%20b");
    assert!(mixin("short", "short").is_err());
}
