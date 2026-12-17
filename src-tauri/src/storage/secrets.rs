//! Transparent field-level at-rest encryption for sensitive SQLite columns
//! (vault passwords, SSH host passwords, and SSH private keys).
//!
//! A single 256-bit data encryption key (DEK) is lazily loaded from or created
//! in the platform credential store (OS Keychain / Windows Credential Manager /
//! Linux Secret Service / Android Keystore) and cached in zeroizing memory.
//! Legacy plaintext rows are read transparently and upgraded in place.

use std::sync::Arc;

use base64::engine::general_purpose::STANDARD as B64;
use base64::Engine;
use chacha20poly1305::aead::{Aead, Generate, KeyInit, Payload};
use chacha20poly1305::{ChaCha20Poly1305, Key, Nonce};
use parking_lot::Mutex;
use zeroize::Zeroizing;

use crate::error::{AppError, AppResult};

pub(crate) const ENCRYPTED_PREFIX: &str = "enc:v1:";
const KEY_LEN: usize = 32;
const NONCE_LEN: usize = 12;
const TAG_LEN: usize = 16;

/// Platform-backed store holding the base64-encoded 256-bit local DEK.
pub(crate) trait SecretKeyStore: Send + Sync {
    fn read_key(&self) -> AppResult<Option<Zeroizing<String>>>;
    fn write_key(&self, encoded: &str) -> AppResult<()>;
    fn clear_key(&self) -> AppResult<()>;
}

struct Inner {
    store: Arc<dyn SecretKeyStore>,
    /// Protects both the cached DEK and concurrent lazy initialization.
    dek: Mutex<Option<Zeroizing<[u8; KEY_LEN]>>>,
}

#[derive(Clone)]
pub(crate) struct SecretCipher {
    inner: Arc<Inner>,
}

impl SecretCipher {
    pub(crate) fn new(store: Arc<dyn SecretKeyStore>) -> Self {
        Self {
            inner: Arc::new(Inner {
                store,
                dek: Mutex::new(None),
            }),
        }
    }

    #[cfg(test)]
    pub(crate) fn in_memory() -> Self {
        Self::new(Arc::new(MemoryKeyStore::default()))
    }

    /// Clear only the in-memory DEK cache without removing the persisted key.
    #[cfg(any(target_os = "android", test))]
    pub(crate) fn clear_cache(&self) {
        *self.inner.dek.lock() = None;
    }

    /// Remove the DEK from both memory and the platform credential store.
    /// Used during full app data reset after sensitive tables have been wiped.
    pub(crate) fn clear(&self) -> AppResult<()> {
        let mut guard = self.inner.dek.lock();
        *guard = None;
        self.inner.store.clear_key()
    }

    /// Encrypt a non-empty secret with ChaCha20-Poly1305 bound to `aad`.
    /// Empty strings stay empty so empty fields never trigger keychain access.
    pub(crate) fn encrypt(&self, aad: &str, plaintext: &str) -> AppResult<String> {
        if plaintext.is_empty() {
            return Ok(String::new());
        }
        let dek = self.get_or_create_dek()?;
        let key = Key::from(*dek);
        let cipher = ChaCha20Poly1305::new(&key);
        let nonce = Nonce::generate();
        let ciphertext = cipher
            .encrypt(
                &nonce,
                Payload {
                    msg: plaintext.as_bytes(),
                    aad: aad.as_bytes(),
                },
            )
            .map_err(|_| AppError::external("credential:store", "Failed to encrypt credential"))?;
        let mut combined = Vec::with_capacity(NONCE_LEN + ciphertext.len());
        combined.extend_from_slice(nonce.as_slice());
        combined.extend_from_slice(&ciphertext);
        let mut output =
            String::with_capacity(ENCRYPTED_PREFIX.len() + (combined.len() * 4) / 3 + 4);
        output.push_str(ENCRYPTED_PREFIX);
        B64.encode_string(&combined, &mut output);
        Ok(output)
    }

    pub(crate) fn encrypt_opt(
        &self,
        aad: &str,
        plaintext: Option<&str>,
    ) -> AppResult<Option<String>> {
        match plaintext {
            None => Ok(None),
            Some("") => Ok(Some(String::new())),
            Some(value) => self.encrypt(aad, value).map(Some),
        }
    }

    /// Decrypt a stored value. Returns `(plaintext, needs_migration)` where
    /// `needs_migration` is `true` for non-empty legacy plaintext values.
    pub(crate) fn decrypt(&self, aad: &str, stored: &str) -> AppResult<(String, bool)> {
        if stored.is_empty() {
            return Ok((String::new(), false));
        }
        let Some(encoded) = stored.strip_prefix(ENCRYPTED_PREFIX) else {
            return Ok((stored.to_string(), true));
        };
        let raw = B64.decode(encoded).map_err(|_| decrypt_error())?;
        if raw.len() < NONCE_LEN + TAG_LEN {
            return Err(decrypt_error());
        }
        let dek = self.load_existing_dek()?;
        let key = Key::from(*dek);
        let cipher = ChaCha20Poly1305::new(&key);
        let nonce = Nonce::try_from(&raw[..NONCE_LEN]).map_err(|_| decrypt_error())?;
        let mut plaintext = Zeroizing::new(
            cipher
                .decrypt(
                    &nonce,
                    Payload {
                        msg: &raw[NONCE_LEN..],
                        aad: aad.as_bytes(),
                    },
                )
                .map_err(|_| decrypt_error())?,
        );
        let text =
            String::from_utf8(std::mem::take(&mut *plaintext)).map_err(|_| decrypt_error())?;
        Ok((text, false))
    }

    pub(crate) fn decrypt_opt(
        &self,
        aad: &str,
        stored: Option<String>,
    ) -> AppResult<(Option<String>, bool)> {
        match stored {
            None => Ok((None, false)),
            Some(value) if value.is_empty() => Ok((Some(value), false)),
            Some(value) => {
                let (plain, needs_migration) = self.decrypt(aad, &value)?;
                Ok((Some(plain), needs_migration))
            }
        }
    }

    fn get_or_create_dek(&self) -> AppResult<Zeroizing<[u8; KEY_LEN]>> {
        let mut guard = self.inner.dek.lock();
        if let Some(cached) = guard.as_ref() {
            return Ok(cached.clone());
        }
        if let Some(encoded) = self.inner.store.read_key()? {
            let key = decode_dek(&encoded)?;
            *guard = Some(key.clone());
            return Ok(key);
        }
        let generated = Key::generate();
        let mut key = Zeroizing::new([0u8; KEY_LEN]);
        key.copy_from_slice(generated.as_slice());
        let encoded = Zeroizing::new(B64.encode(*key));
        self.inner.store.write_key(&encoded)?;
        *guard = Some(key.clone());
        Ok(key)
    }

    fn load_existing_dek(&self) -> AppResult<Zeroizing<[u8; KEY_LEN]>> {
        let mut guard = self.inner.dek.lock();
        if let Some(cached) = guard.as_ref() {
            return Ok(cached.clone());
        }
        let encoded = self.inner.store.read_key()?.ok_or_else(|| {
            AppError::external(
                "credential:decrypt",
                "Encryption key is missing from the system credential store",
            )
        })?;
        let key = decode_dek(&encoded)?;
        *guard = Some(key.clone());
        Ok(key)
    }
}

fn decode_dek(encoded: &str) -> AppResult<Zeroizing<[u8; KEY_LEN]>> {
    let bytes = Zeroizing::new(B64.decode(encoded.trim()).map_err(|_| {
        AppError::external("credential:store", "Stored encryption key is malformed")
    })?);
    if bytes.len() != KEY_LEN {
        return Err(AppError::external(
            "credential:store",
            "Stored encryption key has an unexpected length",
        ));
    }
    let mut key = Zeroizing::new([0u8; KEY_LEN]);
    key.copy_from_slice(&bytes);
    Ok(key)
}

fn decrypt_error() -> AppError {
    AppError::external("credential:decrypt", "Failed to decrypt stored credentials")
}

pub(crate) fn vault_password_aad(id: &str) -> String {
    format!("vault_entries.password:{id}")
}

pub(crate) fn host_password_aad(id: &str) -> String {
    format!("hosts.password:{id}")
}

pub(crate) fn ssh_key_aad(id: &str) -> String {
    format!("ssh_keys.private_key:{id}")
}

/// Opportunistically upgrade legacy plaintext credentials in-place using a
/// compare-and-swap predicate so concurrent edits are never overwritten.
pub(crate) fn migrate_plaintext_column(
    conn: &mut rusqlite::Connection,
    secrets: &SecretCipher,
    label: &str,
    update_sql: &str,
    aad_for: impl Fn(&str) -> String,
    pending: &[(String, String)],
) {
    let mut encrypted = Vec::with_capacity(pending.len());
    for (id, plain) in pending {
        match secrets.encrypt(&aad_for(id), plain) {
            Ok(ciphertext) => encrypted.push((id.as_str(), ciphertext, plain.as_str())),
            Err(error) => {
                crate::runtime_log!("{label} encryption migration deferred: {}", error.code);
                return;
            }
        }
    }
    let mut write = || -> AppResult<()> {
        let tx = conn.transaction()?;
        for (id, ciphertext, plain) in &encrypted {
            tx.execute(update_sql, rusqlite::params![id, ciphertext, plain])?;
        }
        tx.commit()?;
        Ok(())
    };
    if let Err(error) = write() {
        crate::runtime_log!("{label} encryption migration deferred: {}", error.code);
    }
}

#[cfg(test)]
#[derive(Default)]
pub(crate) struct MemoryKeyStore {
    value: Mutex<Option<Zeroizing<String>>>,
}

#[cfg(test)]
impl SecretKeyStore for MemoryKeyStore {
    fn read_key(&self) -> AppResult<Option<Zeroizing<String>>> {
        Ok(self.value.lock().clone())
    }

    fn write_key(&self, encoded: &str) -> AppResult<()> {
        *self.value.lock() = Some(Zeroizing::new(encoded.to_string()));
        Ok(())
    }

    fn clear_key(&self) -> AppResult<()> {
        *self.value.lock() = None;
        Ok(())
    }
}

#[cfg(test)]
#[path = "secrets_tests.rs"]
mod tests;
