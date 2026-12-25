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
use parking_lot::{Condvar, Mutex};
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

struct InFlightDek {
    result: Mutex<Option<AppResult<Zeroizing<[u8; KEY_LEN]>>>>,
    done: Condvar,
}

impl InFlightDek {
    fn new() -> Self {
        Self {
            result: Mutex::new(None),
            done: Condvar::new(),
        }
    }

    fn wait(&self) -> AppResult<Zeroizing<[u8; KEY_LEN]>> {
        let mut guard = self.result.lock();
        while guard.is_none() {
            self.done.wait(&mut guard);
        }
        guard.clone().unwrap_or_else(|| {
            Err(AppError::external(
                "credential:store",
                "Failed to read the system credential store",
            ))
        })
    }

    fn finish(&self, outcome: AppResult<Zeroizing<[u8; KEY_LEN]>>) {
        let mut guard = self.result.lock();
        *guard = Some(outcome);
        self.done.notify_all();
    }
}

#[derive(Default)]
struct DekState {
    dek: Option<Zeroizing<[u8; KEY_LEN]>>,
    epoch: u64,
    inflight_read: Option<Arc<InFlightDek>>,
    inflight_create: Option<Arc<InFlightDek>>,
}

struct Inner {
    store: Arc<dyn SecretKeyStore>,
    /// Protects the cached DEK, reset epoch, and in-flight singleflight slots.
    state: Mutex<DekState>,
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
                state: Mutex::new(DekState::default()),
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
        let mut state = self.inner.state.lock();
        state.dek = None;
        state.epoch = state.epoch.wrapping_add(1);
    }

    /// Remove the DEK from both memory and the platform credential store.
    /// Used during full app data reset after sensitive tables have been wiped.
    pub(crate) fn clear(&self) -> AppResult<()> {
        let mut state = self.inner.state.lock();
        state.dek = None;
        state.epoch = state.epoch.wrapping_add(1);
        drop(state);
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
        self.load_dek(true)
    }

    fn load_existing_dek(&self) -> AppResult<Zeroizing<[u8; KEY_LEN]>> {
        self.load_dek(false)
    }

    /// Coalesce concurrent DEK loads so simultaneous callers (e.g. StrictMode
    /// double-mount or parallel IPC) trigger at most one OS keychain prompt and
    /// share the outcome, including user denial, without prompting twice.
    fn load_dek(&self, create_if_missing: bool) -> AppResult<Zeroizing<[u8; KEY_LEN]>> {
        let (flight, epoch) = {
            let mut state = self.inner.state.lock();
            if let Some(cached) = state.dek.as_ref() {
                return Ok(cached.clone());
            }
            if create_if_missing {
                if let Some(existing) = state.inflight_create.clone() {
                    drop(state);
                    return existing.wait();
                }
                if let Some(existing) = state.inflight_read.clone() {
                    drop(state);
                    return existing.wait();
                }
            } else if let Some(existing) = state
                .inflight_read
                .clone()
                .or_else(|| state.inflight_create.clone())
            {
                drop(state);
                return existing.wait();
            }
            let flight = Arc::new(InFlightDek::new());
            if create_if_missing {
                state.inflight_create = Some(flight.clone());
            } else {
                state.inflight_read = Some(flight.clone());
            }
            (flight, state.epoch)
        };

        struct FlightCleanup<'a> {
            inner: &'a Inner,
            flight: Arc<InFlightDek>,
            create_if_missing: bool,
            completed: bool,
        }

        impl Drop for FlightCleanup<'_> {
            fn drop(&mut self) {
                if self.completed {
                    return;
                }
                let mut state = self.inner.state.lock();
                if self.create_if_missing {
                    if state
                        .inflight_create
                        .as_ref()
                        .is_some_and(|slot| Arc::ptr_eq(slot, &self.flight))
                    {
                        state.inflight_create = None;
                    }
                } else if state
                    .inflight_read
                    .as_ref()
                    .is_some_and(|slot| Arc::ptr_eq(slot, &self.flight))
                {
                    state.inflight_read = None;
                }
                drop(state);
                self.flight.finish(Err(AppError::external(
                    "credential:store",
                    "Failed to read the system credential store",
                )));
            }
        }

        let mut cleanup = FlightCleanup {
            inner: &self.inner,
            flight: flight.clone(),
            create_if_missing,
            completed: false,
        };

        let outcome = self.fetch_dek_uncached(create_if_missing);

        {
            let mut state = self.inner.state.lock();
            if create_if_missing {
                if state
                    .inflight_create
                    .as_ref()
                    .is_some_and(|slot| Arc::ptr_eq(slot, &flight))
                {
                    state.inflight_create = None;
                }
            } else if state
                .inflight_read
                .as_ref()
                .is_some_and(|slot| Arc::ptr_eq(slot, &flight))
            {
                state.inflight_read = None;
            }
            if state.epoch == epoch {
                if let Ok(ref key) = outcome {
                    state.dek = Some(key.clone());
                }
            }
        }

        cleanup.completed = true;
        flight.finish(outcome.clone());
        outcome
    }

    fn fetch_dek_uncached(&self, create_if_missing: bool) -> AppResult<Zeroizing<[u8; KEY_LEN]>> {
        if let Some(encoded) = self.inner.store.read_key()? {
            return decode_dek(&encoded);
        }
        if !create_if_missing {
            return Err(AppError::external(
                "credential:decrypt",
                "Encryption key is missing from the system credential store",
            ));
        }
        let generated = Key::generate();
        let mut key = Zeroizing::new([0u8; KEY_LEN]);
        key.copy_from_slice(generated.as_slice());
        let encoded = Zeroizing::new(B64.encode(*key));
        self.inner.store.write_key(&encoded)?;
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
