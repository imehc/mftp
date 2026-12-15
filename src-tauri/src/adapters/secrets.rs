//! Platform credential store adapter for the local SQLite field encryption key
//! (DEK). Shares the same OS keychain / Android Keystore backends as the AI
//! credential adapter, isolated under a dedicated `{identifier}.secrets` service
//! and `local-dek-v1` account.

use std::sync::Arc;

use tauri::AppHandle;
use zeroize::Zeroizing;

use crate::error::{AppError, AppResult};
use crate::storage::secrets::{SecretCipher, SecretKeyStore};

const DEK_ACCOUNT: &str = "local-dek-v1";

pub(crate) fn install(app: &AppHandle) -> SecretCipher {
    #[cfg(not(target_os = "android"))]
    {
        let store = NativeSecretKeyStore::new(
            &app.config().identifier,
            Arc::from(keyring::default::default_credential_builder()),
        );
        SecretCipher::new(Arc::new(store))
    }
    #[cfg(target_os = "android")]
    {
        let cipher = SecretCipher::new(Arc::new(AndroidSecretKeyStore(app.clone())));
        crate::adapters::ai::register_secret_cache(&cipher);
        cipher
    }
}

#[cfg(not(target_os = "android"))]
struct NativeSecretKeyStore {
    service: String,
    builder: Arc<keyring::CredentialBuilder>,
}

#[cfg(not(target_os = "android"))]
impl NativeSecretKeyStore {
    fn new(identifier: &str, builder: Arc<keyring::CredentialBuilder>) -> Self {
        Self {
            service: format!("{identifier}.secrets"),
            builder,
        }
    }

    fn entry(&self) -> AppResult<keyring::Entry> {
        self.builder
            .build(None, &self.service, DEK_ACCOUNT)
            .map(keyring::Entry::new_with_credential)
            .map_err(|error| credential_error("open", error))
    }
}

#[cfg(not(target_os = "android"))]
impl SecretKeyStore for NativeSecretKeyStore {
    fn read_key(&self) -> AppResult<Option<Zeroizing<String>>> {
        match self.entry()?.get_password() {
            Ok(value) => Ok(Some(Zeroizing::new(value))),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(error) => Err(credential_error("read", error)),
        }
    }

    fn write_key(&self, encoded: &str) -> AppResult<()> {
        self.entry()?
            .set_password(encoded)
            .map_err(|error| credential_error("write", error))
    }

    fn clear_key(&self) -> AppResult<()> {
        match self.entry()?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(error) => Err(credential_error("delete from", error)),
        }
    }
}

#[cfg(not(target_os = "android"))]
fn credential_error(action: &str, error: keyring::Error) -> AppError {
    AppError::external(
        "credential:store",
        format!(
            "Failed to {action} the system credential store ({})",
            match error {
                keyring::Error::NoEntry => "missing",
                keyring::Error::BadEncoding(_) => "invalid encoding",
                _ => "platform failure",
            }
        ),
    )
}

#[cfg(target_os = "android")]
struct AndroidSecretKeyStore(AppHandle);

#[cfg(target_os = "android")]
impl SecretKeyStore for AndroidSecretKeyStore {
    fn read_key(&self) -> AppResult<Option<Zeroizing<String>>> {
        use tauri_plugin_keystore::{KeystoreExt, RetrieveRequest};
        let app = self.0.clone();
        tauri::async_runtime::block_on(async move {
            app.keystore()
                .retrieve(RetrieveRequest {
                    key: DEK_ACCOUNT.to_string(),
                    prompt: None,
                })
                .await
                .map(|response| response.value.map(Zeroizing::new))
                .map_err(|_| android_failure("read"))
        })
    }

    fn write_key(&self, encoded: &str) -> AppResult<()> {
        use tauri_plugin_keystore::{KeystoreExt, StoreRequest};
        let app = self.0.clone();
        let value = encoded.to_string();
        tauri::async_runtime::block_on(async move {
            app.keystore()
                .store(StoreRequest {
                    key: DEK_ACCOUNT.to_string(),
                    value,
                    prompt: None,
                })
                .await
                .map_err(|_| android_failure("write"))
        })
    }

    fn clear_key(&self) -> AppResult<()> {
        use tauri_plugin_keystore::{KeystoreExt, RemoveRequest};
        let app = self.0.clone();
        tauri::async_runtime::block_on(async move {
            app.keystore()
                .remove(RemoveRequest {
                    key: DEK_ACCOUNT.to_string(),
                })
                .await
                .map_err(|_| android_failure("delete from"))
        })
    }
}

#[cfg(target_os = "android")]
fn android_failure(action: &str) -> AppError {
    // Plugin diagnostics can echo request payloads; never forward them to IPC.
    AppError::external(
        "credential:store",
        format!("Failed to {action} the Android credential store"),
    )
}

#[cfg(all(test, not(target_os = "android")))]
#[path = "secrets_tests.rs"]
mod tests;
