use super::*;
use std::collections::{HashMap, HashSet};

#[test]
fn five_failed_code_attempts_ban_peer_and_block_correct_code() {
    let tokens = Arc::new(Mutex::new(HashMap::new()));
    let attempts = Arc::new(Mutex::new(HashMap::new()));

    for attempt in 1..=4 {
        let outcome = authorize(
            "POST /api/authorize?code=000000 HTTP/1.1",
            Some("123456"),
            &tokens,
            &attempts,
            "192.168.1.20",
            "readWrite",
        );
        assert!(
            matches!(outcome, AuthorizeOutcome::Denied),
            "attempt {attempt} should be denied before reaching ban threshold"
        );
    }

    // The fifth failure must transition the peer into the banned state.
    let fifth = authorize(
        "POST /api/authorize?code=000000 HTTP/1.1",
        Some("123456"),
        &tokens,
        &attempts,
        "192.168.1.20",
        "readWrite",
    );
    assert!(matches!(fifth, AuthorizeOutcome::Banned));

    // Even the correct confirmation code must be rejected while banned.
    let during_ban = authorize(
        "POST /api/authorize?code=123456 HTTP/1.1",
        Some("123456"),
        &tokens,
        &attempts,
        "192.168.1.20",
        "readWrite",
    );
    assert!(matches!(during_ban, AuthorizeOutcome::Banned));
    assert!(tokens.lock().is_empty());
}

#[test]
fn valid_code_before_ban_threshold_clears_failure_counter() {
    let tokens = Arc::new(Mutex::new(HashMap::new()));
    let attempts = Arc::new(Mutex::new(HashMap::new()));

    for _ in 0..4 {
        let outcome = authorize(
            "POST /api/authorize?code=000000 HTTP/1.1",
            Some("654321"),
            &tokens,
            &attempts,
            "192.168.1.21",
            "readOnly",
        );
        assert!(matches!(outcome, AuthorizeOutcome::Denied));
    }

    let ok = authorize(
        "POST /api/authorize?code=654321 HTTP/1.1",
        Some("654321"),
        &tokens,
        &attempts,
        "192.168.1.21",
        "readOnly",
    );
    assert!(matches!(ok, AuthorizeOutcome::Allowed(_)));
    assert!(!attempts.lock().contains_key("192.168.1.21"));
}

#[test]
fn generated_confirmation_codes_are_six_digits_and_non_constant() {
    let mut seen = HashSet::new();
    for _ in 0..64 {
        let code = generate_code();
        assert_eq!(code.len(), 6);
        let number: u32 = code.parse().expect("6-digit numeric code");
        assert!((100_000..=999_999).contains(&number));
        seen.insert(code);
    }
    assert!(
        seen.len() > 1,
        "CSPRNG codes should not collapse to one value"
    );
}
