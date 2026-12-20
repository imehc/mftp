use super::*;

#[test]
fn install_payload_matches_kotlin_invoke_args() {
    let payload = InstallArgs {
        path: "update.apk".into(),
        expected_version_code: 3001,
    };
    assert_eq!(
        serde_json::to_value(payload).unwrap(),
        serde_json::json!({ "path": "update.apk", "expectedVersionCode": 3001 })
    );
}
