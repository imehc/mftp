use super::*;
use crate::adapters::ai::memory::MemoryCredentialBuilder;

#[test]
fn native_secret_store_isolates_by_identifier_and_redacts_errors() {
    let builder = Arc::new(MemoryCredentialBuilder::default());
    let prod = SecretCipher::new(Arc::new(NativeSecretKeyStore::new(
        "com.imehc.mftp",
        builder.clone(),
    )));
    let dev = SecretCipher::new(Arc::new(NativeSecretKeyStore::new(
        "com.imehc.mftp.dev",
        builder.clone(),
    )));

    let ct = prod.encrypt("vault_entries.password:1", "secret").unwrap();
    assert_eq!(
        dev.decrypt("vault_entries.password:1", &ct)
            .unwrap_err()
            .code,
        "credential:decrypt"
    );

    builder.fail_service(Some("com.imehc.mftp.secrets"));
    prod.clear_cache();
    let err = prod.decrypt("vault_entries.password:1", &ct).unwrap_err();
    assert_eq!(err.code, "credential:store");
    assert!(!err.message.contains("private-test-secret"));
}
