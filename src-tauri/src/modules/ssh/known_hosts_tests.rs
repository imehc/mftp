use std::fs;

use super::*;

fn temp_repo(name: &str) -> (KnownHostsRepository, std::path::PathBuf) {
    let root =
        std::env::temp_dir().join(format!("mftp-known-hosts-{name}-{}", uuid::Uuid::new_v4()));
    let storage = Storage::new(root.clone()).unwrap();
    (KnownHostsRepository::new(storage), root)
}

#[test]
fn unknown_then_trusted_then_changed_host_key_flow() {
    let (repo, root) = temp_repo("tofu");
    let key_a = b"ssh-ed25519-sample-host-key-bytes-A";
    let key_b = b"ssh-ed25519-sample-host-key-bytes-B";

    // 1. Unknown host is rejected with full challenge arguments.
    let err = repo
        .verify("Example.COM", 22, "ssh-ed25519", key_a)
        .unwrap_err();
    assert_eq!(err.code, "ssh:host_key_unknown");
    assert_eq!(
        err.args.get("host").map(String::as_str),
        Some("example.com")
    );
    assert_eq!(err.args.get("port").map(String::as_str), Some("22"));
    assert_eq!(
        err.args.get("keyType").map(String::as_str),
        Some("ssh-ed25519")
    );
    let fp_a = compute_fingerprint(key_a);
    let pk_a = encode_public_key(key_a);
    assert_eq!(
        err.args.get("fingerprint").map(String::as_str),
        Some(fp_a.as_str())
    );
    assert_eq!(
        err.args.get("publicKey").map(String::as_str),
        Some(pk_a.as_str())
    );

    // 2. Trusting the key persists and allows subsequent verification (case-insensitive host).
    let trusted = repo
        .trust(SshKnownHostInput {
            host: "EXAMPLE.com".into(),
            port: 22,
            key_type: "ssh-ed25519".into(),
            fingerprint: fp_a.clone(),
            public_key: pk_a.clone(),
        })
        .unwrap();
    assert_eq!(trusted.host, "example.com");
    repo.verify("example.com", 22, "ssh-ed25519", key_a)
        .unwrap();
    // Different port on the same host is treated as a separate identity.
    assert_eq!(
        repo.verify("example.com", 2222, "ssh-ed25519", key_a)
            .unwrap_err()
            .code,
        "ssh:host_key_unknown"
    );

    // 3. Presenting a different key or algorithm raises host_key_changed with old & new fingerprints.
    let changed = repo
        .verify("example.com", 22, "ssh-ed25519", key_b)
        .unwrap_err();
    assert_eq!(changed.code, "ssh:host_key_changed");
    assert_eq!(
        changed.args.get("expectedFingerprint").map(String::as_str),
        Some(fp_a.as_str())
    );
    assert_eq!(
        changed.args.get("fingerprint").map(String::as_str),
        Some(compute_fingerprint(key_b).as_str())
    );
    let alg_changed = repo
        .verify("example.com", 22, "ssh-rsa", key_a)
        .unwrap_err();
    assert_eq!(alg_changed.code, "ssh:host_key_changed");
    assert_eq!(
        alg_changed.args.get("expectedKeyType").map(String::as_str),
        Some("ssh-ed25519")
    );

    // 4. Deleting removes trust so subsequent checks return unknown again.
    assert_eq!(repo.list().unwrap().len(), 1);
    repo.delete("EXAMPLE.COM", 22).unwrap();
    assert!(repo.list().unwrap().is_empty());
    assert_eq!(
        repo.verify("example.com", 22, "ssh-ed25519", key_a)
            .unwrap_err()
            .code,
        "ssh:host_key_unknown"
    );

    fs::remove_dir_all(root).unwrap();
}

#[test]
fn trust_rejects_mismatched_fingerprint_or_invalid_inputs() {
    let (repo, root) = temp_repo("validate");
    let pk = encode_public_key(b"valid-key-bytes");
    let err = repo
        .trust(SshKnownHostInput {
            host: "example.com".into(),
            port: 22,
            key_type: "ssh-ed25519".into(),
            fingerprint: "SHA256:tampered".into(),
            public_key: pk,
        })
        .unwrap_err();
    assert_eq!(err.code, "ssh:known_host_invalid");

    let err = repo
        .trust(SshKnownHostInput {
            host: "   ".into(),
            port: 22,
            key_type: "ssh-ed25519".into(),
            fingerprint: compute_fingerprint(b"abc"),
            public_key: encode_public_key(b"abc"),
        })
        .unwrap_err();
    assert_eq!(err.code, "ssh:known_host_invalid");

    fs::remove_dir_all(root).unwrap();
}
