use std::fs;

use crate::models::ImportMode;
use crate::modules::ai::{AiConnectionConfig, AiRepository};
use crate::modules::hosts::model::{AuthType, HostInput};
use crate::modules::hosts::HostRepository;
use crate::modules::keys::KeyRepository;
use crate::modules::poetry::model::PoetryTranslationMode;
use crate::modules::poetry::translation_store;
use crate::modules::vault::model::VaultEntryInput;
use crate::modules::vault::VaultRepository;
use crate::storage::secrets::{SecretCipher, ENCRYPTED_PREFIX};

use super::*;

#[test]
fn encrypt_then_decrypt_round_trips() {
    let plain = json!({ "sections": { "vault": [{ "title": "demo" }] } });
    let doc = encrypt_envelope(&plain, "secret").expect("encrypt");
    let obj = doc.as_object().expect("object");
    assert_eq!(obj.get("encrypted"), Some(&Value::Bool(true)));
    let decrypted = decrypt_envelope(obj, "secret").expect("decrypt");
    assert_eq!(decrypted, plain);
    assert!(decrypt_envelope(obj, "wrong").is_err());
}

#[test]
fn decrypt_envelope_rejects_excessive_argon2_parameters() {
    let plain = json!({ "sections": {} });
    for (field, bad_value) in [
        ("mCost", json!(MAX_KDF_M_COST + 1)),
        ("mCost", json!(0)),
        ("tCost", json!(MAX_KDF_T_COST + 1)),
        ("pCost", json!(MAX_KDF_P_COST + 1)),
        ("salt", json!(B64.encode([0u8; 4]))),
        ("salt", json!(B64.encode([0u8; 128]))),
    ] {
        let mut doc = encrypt_envelope(&plain, "secret").expect("encrypt");
        doc["kdf"][field] = bad_value;
        let err = decrypt_envelope(doc.as_object().unwrap(), "secret").unwrap_err();
        assert_eq!(err.code, "appdata:format_invalid");
        assert_eq!(err.args.get("field").map(String::as_str), Some(field));
    }
}

#[test]
fn credentials_are_encrypted_at_rest_and_round_trip_across_export_import() {
    let source_root = std::env::temp_dir().join(format!("mftp-cred-src-{}", uuid::Uuid::new_v4()));
    let target_root = std::env::temp_dir().join(format!("mftp-cred-dst-{}", uuid::Uuid::new_v4()));
    let key_file = source_root.join("id_ed25519");
    let source_cipher = SecretCipher::in_memory();
    let source = Storage::with_secrets(source_root.clone(), source_cipher.clone()).unwrap();
    fs::write(
        &key_file,
        "-----BEGIN OPENSSH PRIVATE KEY-----\nsecret-key-body",
    )
    .unwrap();

    let vault_repo = VaultRepository::new(source.clone());
    let host_repo = HostRepository::new(source.clone());
    let key_repo = KeyRepository::new(source.clone());

    let entry = vault_repo
        .create(VaultEntryInput {
            title: "GitHub".into(),
            url: Some("https://github.com".into()),
            username: Some("alice".into()),
            password: Some("vault-secret-123".into()),
            category: Some("work".into()),
            notes: None,
        })
        .unwrap();
    let host = host_repo
        .create(HostInput {
            label: "Prod".into(),
            host: "10.0.0.5".into(),
            port: 22,
            username: "deploy".into(),
            auth_type: AuthType::Password,
            password: Some("ssh-secret-456".into()),
            key_id: None,
            default_path: None,
        })
        .unwrap();
    let key = key_repo
        .import("Main Key".into(), key_file.to_str().unwrap(), false)
        .unwrap();

    // Raw SQLite columns must hold encrypted values, never plaintext.
    {
        let conn = source.conn().unwrap();
        let raw_vault: String = conn
            .query_row(
                "SELECT password FROM vault_entries WHERE id = ?1",
                [&entry.id],
                |r| r.get(0),
            )
            .unwrap();
        let raw_host: String = conn
            .query_row(
                "SELECT password FROM hosts WHERE id = ?1",
                [&host.id],
                |r| r.get(0),
            )
            .unwrap();
        let raw_key: String = conn
            .query_row(
                "SELECT private_key FROM ssh_keys WHERE id = ?1",
                [&key.id],
                |r| r.get(0),
            )
            .unwrap();
        assert!(raw_vault.starts_with(ENCRYPTED_PREFIX));
        assert!(!raw_vault.contains("vault-secret-123"));
        assert!(raw_host.starts_with(ENCRYPTED_PREFIX));
        assert!(!raw_host.contains("ssh-secret-456"));
        assert!(raw_key.starts_with(ENCRYPTED_PREFIX));
        assert!(!raw_key.contains("secret-key-body"));
    }

    // Reopening with the same DEK reads back original plaintext.
    let reopened = Storage::with_secrets(source_root.clone(), source_cipher).unwrap();
    assert_eq!(
        VaultRepository::new(reopened.clone()).list().unwrap()[0]
            .password
            .as_deref(),
        Some("vault-secret-123")
    );
    assert_eq!(
        HostRepository::new(reopened.clone())
            .get(&host.id)
            .unwrap()
            .password
            .as_deref(),
        Some("ssh-secret-456")
    );
    assert_eq!(
        KeyRepository::new(reopened.clone())
            .private_key(&key.id)
            .unwrap(),
        "-----BEGIN OPENSSH PRIVATE KEY-----\nsecret-key-body"
    );

    // Encrypted backup exported from source imports into target with an independent DEK.
    let backup = reopened
        .export_document(
            &[ExportSection::Vault, ExportSection::Hosts],
            Some("backup-pass"),
        )
        .unwrap();
    assert!(!backup.contains("vault-secret-123"));
    assert!(!backup.contains("ssh-secret-456"));

    let target = Storage::new(target_root.clone()).unwrap();
    target
        .import_document(&backup, Some("backup-pass"), ImportMode::Merge)
        .unwrap();
    target
        .import_document(&backup, Some("backup-pass"), ImportMode::Append)
        .unwrap();

    let target_vault = VaultRepository::new(target.clone()).list().unwrap();
    let target_hosts = HostRepository::new(target.clone()).list().unwrap();
    assert_eq!(target_vault.len(), 2);
    assert!(target_vault
        .iter()
        .all(|item| item.password.as_deref() == Some("vault-secret-123")));
    assert_eq!(target_hosts.len(), 2);
    assert!(target_hosts
        .iter()
        .all(|item| item.password.as_deref() == Some("ssh-secret-456")));

    // Imported rows in target DB must also be encrypted at rest.
    let conn = target.conn().unwrap();
    let mut stmt = conn.prepare("SELECT password FROM vault_entries").unwrap();
    let raw_passwords: Vec<String> = stmt
        .query_map([], |r| r.get(0))
        .unwrap()
        .collect::<Result<_, _>>()
        .unwrap();
    assert!(raw_passwords
        .iter()
        .all(|pw| pw.starts_with(ENCRYPTED_PREFIX)));

    fs::remove_dir_all(source_root).unwrap();
    fs::remove_dir_all(target_root).unwrap();
}

#[test]
fn legacy_plaintext_credentials_upgrade_transparently_in_place() {
    let root = std::env::temp_dir().join(format!("mftp-cred-legacy-{}", uuid::Uuid::new_v4()));
    let cipher = SecretCipher::in_memory();
    let storage = Storage::with_secrets(root.clone(), cipher).unwrap();
    {
        let conn = storage.conn().unwrap();
        conn.execute(
            "INSERT INTO vault_entries(id, title, password, created_at, updated_at) VALUES('v1', 'Legacy', 'old-vault-pw', 1, 1)",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO hosts(id, label, host, port, username, auth_type, password, created_at, updated_at) VALUES('h1', 'Old', '1.2.3.4', 22, 'root', 'password', 'old-ssh-pw', 1, 1)",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO ssh_keys(id, label, filename, private_key, has_passphrase, created_at) VALUES('k1', 'OldKey', 'id_rsa', 'legacy-private-key', 0, 1)",
            [],
        )
        .unwrap();
    }

    let vault = VaultRepository::new(storage.clone()).list().unwrap();
    assert_eq!(vault[0].password.as_deref(), Some("old-vault-pw"));
    let hosts = HostRepository::new(storage.clone()).list().unwrap();
    assert_eq!(hosts[0].password.as_deref(), Some("old-ssh-pw"));
    let keys = KeyRepository::new(storage.clone());
    assert_eq!(keys.list().unwrap().len(), 1);
    assert_eq!(keys.private_key("k1").unwrap(), "legacy-private-key");

    // Verify all three rows were upgraded in place to encrypted ciphertext.
    let conn = storage.conn().unwrap();
    let raw_v: String = conn
        .query_row(
            "SELECT password FROM vault_entries WHERE id = 'v1'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    let raw_h: String = conn
        .query_row("SELECT password FROM hosts WHERE id = 'h1'", [], |r| {
            r.get(0)
        })
        .unwrap();
    let raw_k: String = conn
        .query_row(
            "SELECT private_key FROM ssh_keys WHERE id = 'k1'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert!(raw_v.starts_with(ENCRYPTED_PREFIX));
    assert!(raw_h.starts_with(ENCRYPTED_PREFIX));
    assert!(raw_k.starts_with(ENCRYPTED_PREFIX));

    fs::remove_dir_all(root).unwrap();
}

#[test]
fn ai_translation_export_round_trips_without_connection_config() {
    let source_root = std::env::temp_dir().join(format!("mftp-ai-export-{}", uuid::Uuid::new_v4()));
    let target_root = std::env::temp_dir().join(format!("mftp-ai-import-{}", uuid::Uuid::new_v4()));
    let source = Storage::new(source_root.clone()).unwrap();
    AiRepository::new(source.clone())
        .save_connection(&AiConnectionConfig {
            protocol: Default::default(),
            base_url: "https://private-provider.example".into(),
            model: "translation-model".into(),
            streaming_enabled: true,
        })
        .unwrap();
    translation_store::upsert(
        &source,
        "poem-uid",
        &"a".repeat(64),
        "zh-CN",
        PoetryTranslationMode::Literal,
        1,
        translation_store::GeneratedTranslation {
            content: "白话译文",
            model: "translation-model",
        },
    )
    .unwrap();

    let raw = source
        .export_document(&[ExportSection::AiTranslations], None)
        .unwrap();
    assert!(raw.contains("aiTranslations"));
    assert!(!raw.contains("private-provider.example"));

    let target = Storage::new(target_root.clone()).unwrap();
    let report = target
        .import_document(&raw, None, ImportMode::Merge)
        .unwrap();
    assert_eq!(report.sections[0].section, ExportSection::AiTranslations);
    assert_eq!(translation_store::all(&target).unwrap().len(), 1);
    target
        .import_document(&raw, None, ImportMode::Append)
        .unwrap();
    assert_eq!(translation_store::all(&target).unwrap().len(), 1);

    fs::remove_dir_all(source_root).unwrap();
    fs::remove_dir_all(target_root).unwrap();
}
