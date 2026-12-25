use std::sync::{
    atomic::{AtomicUsize, Ordering},
    Arc,
};

use parking_lot::Mutex;
use zeroize::Zeroizing;

use super::*;

#[derive(Default)]
struct CountingStore {
    value: Mutex<Option<Zeroizing<String>>>,
    reads: AtomicUsize,
    writes: AtomicUsize,
    clears: AtomicUsize,
}

impl SecretKeyStore for CountingStore {
    fn read_key(&self) -> AppResult<Option<Zeroizing<String>>> {
        self.reads.fetch_add(1, Ordering::SeqCst);
        Ok(self.value.lock().clone())
    }

    fn write_key(&self, encoded: &str) -> AppResult<()> {
        self.writes.fetch_add(1, Ordering::SeqCst);
        *self.value.lock() = Some(Zeroizing::new(encoded.to_string()));
        Ok(())
    }

    fn clear_key(&self) -> AppResult<()> {
        self.clears.fetch_add(1, Ordering::SeqCst);
        *self.value.lock() = None;
        Ok(())
    }
}

#[test]
fn empty_values_skip_credential_store_entirely() {
    let store = Arc::new(CountingStore::default());
    let cipher = SecretCipher::new(store.clone());

    assert_eq!(cipher.encrypt("aad", "").unwrap(), "");
    assert_eq!(cipher.encrypt_opt("aad", None).unwrap(), None);
    assert_eq!(
        cipher.encrypt_opt("aad", Some("")).unwrap(),
        Some(String::new())
    );
    assert_eq!(cipher.decrypt("aad", "").unwrap(), (String::new(), false));
    assert_eq!(cipher.decrypt_opt("aad", None).unwrap(), (None, false));
    assert_eq!(store.reads.load(Ordering::SeqCst), 0);
    assert_eq!(store.writes.load(Ordering::SeqCst), 0);
}

#[test]
fn encrypt_then_decrypt_round_trips_and_caches_dek() {
    let store = Arc::new(CountingStore::default());
    let cipher = SecretCipher::new(store.clone());
    let aad = vault_password_aad("entry-1");

    let first = cipher.encrypt(&aad, "super-secret-password").unwrap();
    let second = cipher.encrypt(&aad, "super-secret-password").unwrap();
    assert!(first.starts_with(ENCRYPTED_PREFIX));
    assert_ne!(first, second, "fresh random nonce must vary ciphertext");
    assert!(!first.contains("super-secret-password"));

    let (plain, migrated) = cipher.decrypt(&aad, &first).unwrap();
    assert_eq!(plain, "super-secret-password");
    assert!(!migrated);

    // A literal secret that starts with the ciphertext prefix still round-trips.
    let prefixed = cipher.encrypt(&aad, "enc:v1:user-password").unwrap();
    let (decoded, migrated) = cipher.decrypt(&aad, &prefixed).unwrap();
    assert_eq!(decoded, "enc:v1:user-password");
    assert!(!migrated);

    // One initial read + one write; subsequent encrypts/decrypts use the cache.
    assert_eq!(store.reads.load(Ordering::SeqCst), 1);
    assert_eq!(store.writes.load(Ordering::SeqCst), 1);

    // Clearing only the cache reloads the same DEK from the store.
    cipher.clear_cache();
    let (plain_after_reload, _) = cipher.decrypt(&aad, &second).unwrap();
    assert_eq!(plain_after_reload, "super-secret-password");
    assert_eq!(store.reads.load(Ordering::SeqCst), 2);
}

#[test]
fn wrong_aad_or_tampered_ciphertext_fails_without_leaking_secret() {
    let cipher = SecretCipher::in_memory();
    let aad_a = vault_password_aad("entry-a");
    let aad_b = vault_password_aad("entry-b");
    let ciphertext = cipher.encrypt(&aad_a, "do-not-leak-me").unwrap();

    let err = cipher.decrypt(&aad_b, &ciphertext).unwrap_err();
    assert_eq!(err.code, "credential:decrypt");
    assert!(!err.message.contains("do-not-leak-me"));
    assert!(!err.message.contains(&ciphertext));

    let err = cipher
        .decrypt(&aad_a, "enc:v1:not-valid-b64!!!")
        .unwrap_err();
    assert_eq!(err.code, "credential:decrypt");
}

#[test]
fn decrypt_does_not_create_new_key_when_store_is_empty() {
    let store = Arc::new(CountingStore::default());
    let cipher_with_key = SecretCipher::in_memory();
    let ciphertext = cipher_with_key
        .encrypt(&host_password_aad("host-1"), "ssh-pass")
        .unwrap();

    let empty_cipher = SecretCipher::new(store.clone());
    let err = empty_cipher
        .decrypt(&host_password_aad("host-1"), &ciphertext)
        .unwrap_err();
    assert_eq!(err.code, "credential:decrypt");
    assert_eq!(store.writes.load(Ordering::SeqCst), 0);
}

#[test]
fn concurrent_decrypt_coalesces_denied_keychain_reads_into_one_prompt() {
    use std::sync::Barrier;
    use std::time::Duration;

    struct BlockingDeniedStore {
        reads: AtomicUsize,
        entered: Mutex<bool>,
        cond: parking_lot::Condvar,
    }

    impl SecretKeyStore for BlockingDeniedStore {
        fn read_key(&self) -> AppResult<Option<Zeroizing<String>>> {
            self.reads.fetch_add(1, Ordering::SeqCst);
            {
                let mut entered = self.entered.lock();
                *entered = true;
                self.cond.notify_all();
            }
            std::thread::sleep(Duration::from_millis(60));
            Err(AppError::external("credential:store", "User canceled"))
        }

        fn write_key(&self, _encoded: &str) -> AppResult<()> {
            Ok(())
        }

        fn clear_key(&self) -> AppResult<()> {
            Ok(())
        }
    }

    let source = SecretCipher::in_memory();
    let aad = vault_password_aad("entry-concurrent");
    let ciphertext = source.encrypt(&aad, "pw").unwrap();

    let store = Arc::new(BlockingDeniedStore {
        reads: AtomicUsize::new(0),
        entered: Mutex::new(false),
        cond: parking_lot::Condvar::new(),
    });
    let cipher = SecretCipher::new(store.clone());
    let start = Arc::new(Barrier::new(2));

    let c1 = cipher.clone();
    let ct1 = ciphertext.clone();
    let aad1 = aad.clone();
    let b1 = start.clone();
    let t1 = std::thread::spawn(move || {
        b1.wait();
        c1.decrypt(&aad1, &ct1)
    });

    let c2 = cipher.clone();
    let ct2 = ciphertext.clone();
    let aad2 = aad.clone();
    let b2 = start.clone();
    let store2 = store.clone();
    let t2 = std::thread::spawn(move || {
        b2.wait();
        // Wait until one worker has entered read_key so both overlap in flight.
        let mut entered = store2.entered.lock();
        while !*entered {
            store2.cond.wait(&mut entered);
        }
        drop(entered);
        c2.decrypt(&aad2, &ct2)
    });

    assert_eq!(t1.join().unwrap().unwrap_err().code, "credential:store");
    assert_eq!(t2.join().unwrap().unwrap_err().code, "credential:store");
    assert_eq!(
        store.reads.load(Ordering::SeqCst),
        1,
        "concurrent callers must share a single keychain prompt"
    );

    // An explicit retry after the in-flight attempt completes runs a fresh read.
    assert_eq!(
        cipher.decrypt(&aad, &ciphertext).unwrap_err().code,
        "credential:store"
    );
    assert_eq!(store.reads.load(Ordering::SeqCst), 2);
}

#[test]
fn concurrent_create_waits_for_existing_dek_read() {
    use std::sync::Barrier;
    use std::time::Duration;

    struct BlockingExistingStore {
        value: Zeroizing<String>,
        reads: AtomicUsize,
        entered: std::sync::mpsc::Sender<()>,
    }

    impl SecretKeyStore for BlockingExistingStore {
        fn read_key(&self) -> AppResult<Option<Zeroizing<String>>> {
            self.reads.fetch_add(1, Ordering::SeqCst);
            let _ = self.entered.send(());
            std::thread::sleep(Duration::from_millis(60));
            Ok(Some(self.value.clone()))
        }

        fn write_key(&self, _encoded: &str) -> AppResult<()> {
            Ok(())
        }

        fn clear_key(&self) -> AppResult<()> {
            Ok(())
        }
    }

    let seed_store = Arc::new(CountingStore::default());
    let seed_cipher = SecretCipher::new(seed_store.clone());
    let ciphertext = seed_cipher.encrypt("aad", "existing").unwrap();
    let encoded_key = seed_store.value.lock().clone().unwrap();
    let (entered_tx, entered_rx) = std::sync::mpsc::channel();
    let store = Arc::new(BlockingExistingStore {
        value: encoded_key,
        reads: AtomicUsize::new(0),
        entered: entered_tx,
    });
    let cipher = SecretCipher::new(store.clone());
    let start = Arc::new(Barrier::new(2));

    let decrypt_cipher = cipher.clone();
    let decrypt_start = start.clone();
    let decrypt = std::thread::spawn(move || {
        decrypt_start.wait();
        decrypt_cipher.decrypt("aad", &ciphertext)
    });

    let create_cipher = cipher.clone();
    let create_start = start.clone();
    let create = std::thread::spawn(move || {
        create_start.wait();
        let _ = entered_rx.recv();
        create_cipher.encrypt("aad", "new secret")
    });

    assert_eq!(decrypt.join().unwrap().unwrap().0, "existing");
    assert!(create.join().unwrap().is_ok());
    assert_eq!(store.reads.load(Ordering::SeqCst), 1);
}

#[test]
fn legacy_plaintext_is_returned_and_flagged_for_migration() {
    let store = Arc::new(CountingStore::default());
    let cipher = SecretCipher::new(store.clone());
    let (plain, needs_migration) = cipher
        .decrypt(&ssh_key_aad("key-1"), "-----BEGIN OPENSSH PRIVATE KEY-----")
        .unwrap();
    assert_eq!(plain, "-----BEGIN OPENSSH PRIVATE KEY-----");
    assert!(needs_migration);
    assert_eq!(store.reads.load(Ordering::SeqCst), 0);
}

#[test]
fn clear_removes_key_from_memory_and_store() {
    let store = Arc::new(CountingStore::default());
    let cipher = SecretCipher::new(store.clone());
    let ciphertext = cipher.encrypt(&vault_password_aad("v1"), "pw").unwrap();

    cipher.clear().unwrap();
    assert_eq!(store.clears.load(Ordering::SeqCst), 1);
    assert_eq!(
        cipher
            .decrypt(&vault_password_aad("v1"), &ciphertext)
            .unwrap_err()
            .code,
        "credential:decrypt"
    );
}
