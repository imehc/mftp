use crate::error::{AppError, AppResult, CustomErrorCode};
use crate::models::{BackupOperation, BackupProgress, BackupStage, ExportSection, ImportPreview};
use argon2::{Algorithm, Argon2, Params, Version};
use base64::engine::general_purpose::STANDARD as B64;
use base64::Engine;
use chacha20poly1305::aead::{Aead, Generate, KeyInit};
use chacha20poly1305::{ChaCha20Poly1305, Key, Nonce};
use serde_json::{json, Map, Value};
use std::convert::TryFrom;

use super::{now_ms, Storage};

// Argon2id parameters recorded in the file so future defaults can change
// without breaking old exports.
const KDF_M_COST: u32 = 19456;
const KDF_T_COST: u32 = 2;
const KDF_P_COST: u32 = 1;
// Upper bounds prevent a crafted backup file from triggering memory/CPU DoS
// during key derivation while allowing generous headroom for future upgrades.
const MAX_KDF_M_COST: u32 = 262_144;
const MAX_KDF_T_COST: u32 = 16;
const MAX_KDF_P_COST: u32 = 16;
const MIN_KDF_SALT_BYTES: usize = 8;
const MAX_KDF_SALT_BYTES: usize = 64;
const MAX_BACKUP_JSON_BYTES: usize = 96_000_000;
const MAX_BACKUP_PLAIN_BYTES: usize = 48_000_000;

fn derive_key(
    password: &str,
    salt: &[u8],
    m: u32,
    t: u32,
    p: u32,
) -> AppResult<zeroize::Zeroizing<[u8; 32]>> {
    let params = Params::new(m, t, p, Some(32)).map_err(|_| {
        AppError::external("crypto:kdf_params", "Invalid key derivation parameters")
    })?;
    let argon = Argon2::new(Algorithm::Argon2id, Version::V0x13, params);
    let mut key = zeroize::Zeroizing::new([0u8; 32]);
    argon
        .hash_password_into(password.as_bytes(), salt, &mut *key)
        .map_err(|_| AppError::external("crypto:kdf_derive", "Key derivation failed"))?;
    Ok(key)
}

fn encrypt_envelope(plain: &Value, password: &str) -> AppResult<Value> {
    // `Generate` uses the system CSPRNG re-exported by `aead` (already a
    // dependency via `chacha20poly1305`), so no extra crate is needed.
    let nonce = Nonce::generate();
    // Salt needs 16 bytes; build it from two CSPRNG-generated nonces.
    let salt_tail = Nonce::generate();
    let mut salt = [0u8; 16];
    salt[..12].copy_from_slice(nonce.as_slice());
    salt[12..].copy_from_slice(&salt_tail.as_slice()[..4]);
    let key_bytes = derive_key(password, &salt, KDF_M_COST, KDF_T_COST, KDF_P_COST)?;
    let key = Key::from(*key_bytes);
    let cipher = ChaCha20Poly1305::new(&key);
    let plaintext = zeroize::Zeroizing::new(serde_json::to_vec(plain).map_err(AppError::from)?);
    let ciphertext = cipher
        .encrypt(&nonce, plaintext.as_slice())
        .map_err(|_| AppError::external("crypto:encrypt", "Encryption failed"))?;
    Ok(json!({
        "app": "mftp",
        "format": plain.get("format").and_then(Value::as_u64).unwrap_or(1),
        "encrypted": true,
        "kdf": {
            "algo": "argon2id",
            "salt": B64.encode(salt),
            "mCost": KDF_M_COST,
            "tCost": KDF_T_COST,
            "pCost": KDF_P_COST,
        },
        "cipher": "chacha20poly1305",
        "nonce": B64.encode(nonce),
        "data": B64.encode(ciphertext),
    }))
}

fn b64_field(obj: &Map<String, Value>, key: &str) -> AppResult<Vec<u8>> {
    // The field name is a fixed envelope key, never file content, so it is
    // safe to expose as a diagnostic argument.
    let missing = || AppError::custom(CustomErrorCode::AppDataFormatInvalid).with_arg("field", key);
    let raw = obj.get(key).and_then(Value::as_str).ok_or_else(missing)?;
    B64.decode(raw).map_err(|_| missing())
}

/// Decrypt an encrypted export back into its plain envelope.
pub(super) fn decrypt_envelope(doc: &Map<String, Value>, password: &str) -> AppResult<Value> {
    let kdf = doc.get("kdf").and_then(Value::as_object).ok_or_else(|| {
        AppError::custom(CustomErrorCode::AppDataFormatInvalid).with_arg("field", "kdf")
    })?;
    if kdf.get("algo").and_then(Value::as_str) != Some("argon2id") {
        return Err(AppError::custom(CustomErrorCode::AppDataKdfUnsupported));
    }
    let salt = b64_field(kdf, "salt")?;
    if !(MIN_KDF_SALT_BYTES..=MAX_KDF_SALT_BYTES).contains(&salt.len()) {
        return Err(
            AppError::custom(CustomErrorCode::AppDataFormatInvalid).with_arg("field", "salt")
        );
    }
    let read_bounded = |key: &str, max: u32| -> AppResult<u32> {
        let value = kdf
            .get(key)
            .and_then(Value::as_u64)
            .and_then(|v| u32::try_from(v).ok())
            .filter(|&v| v >= 1 && v <= max)
            .ok_or_else(|| {
                AppError::custom(CustomErrorCode::AppDataFormatInvalid).with_arg("field", key)
            })?;
        Ok(value)
    };
    let m_cost = read_bounded("mCost", MAX_KDF_M_COST)?;
    let t_cost = read_bounded("tCost", MAX_KDF_T_COST)?;
    let p_cost = read_bounded("pCost", MAX_KDF_P_COST)?;
    let key_bytes = derive_key(password, &salt, m_cost, t_cost, p_cost)?;
    if doc.get("cipher").and_then(Value::as_str) != Some("chacha20poly1305") {
        return Err(AppError::custom(CustomErrorCode::AppDataCipherUnsupported));
    }
    let nonce = b64_field(doc, "nonce")?;
    let data = b64_field(doc, "data")?;
    let key = Key::from(*key_bytes);
    let cipher = ChaCha20Poly1305::new(&key);
    let nonce = Nonce::try_from(nonce.as_slice())
        .map_err(|_| AppError::custom(CustomErrorCode::AppDataDecryptFailed))?;
    let plaintext = zeroize::Zeroizing::new(
        cipher
            .decrypt(&nonce, data.as_slice())
            .map_err(|_| AppError::custom(CustomErrorCode::AppDataDecryptFailed))?,
    );
    if plaintext.len() > MAX_BACKUP_PLAIN_BYTES {
        return Err(AppError::custom(CustomErrorCode::AppDataTooLarge));
    }
    // Decrypted content is untrusted input; report a safe diagnosis without
    // serde details that could echo plaintext tokens.
    serde_json::from_slice(&plaintext)
        .map_err(|_| AppError::custom(CustomErrorCode::AppDataDecryptFailed))
}

pub(super) fn section_key(section: ExportSection) -> &'static str {
    match section {
        ExportSection::Vault => "vault",
        ExportSection::Music => "music",
        ExportSection::Hosts => "hosts",
        ExportSection::Todo => "todo",
        ExportSection::Lan => "lan",
        ExportSection::AiTranslations => "aiTranslations",
    }
}

pub(super) fn section_from_key(key: &str) -> Option<ExportSection> {
    match key {
        "vault" => Some(ExportSection::Vault),
        "music" => Some(ExportSection::Music),
        "hosts" => Some(ExportSection::Hosts),
        "todo" => Some(ExportSection::Todo),
        "lan" => Some(ExportSection::Lan),
        "aiTranslations" => Some(ExportSection::AiTranslations),
        _ => None,
    }
}

pub(super) fn parse_document(raw: &str) -> AppResult<Map<String, Value>> {
    if raw.len() > MAX_BACKUP_JSON_BYTES {
        return Err(AppError::custom(CustomErrorCode::AppDataTooLarge));
    }
    let value: Value =
        serde_json::from_str(raw).map_err(|_| AppError::custom(CustomErrorCode::AppDataNotJson))?;
    let obj = value
        .as_object()
        .filter(|obj| obj.get("app").and_then(Value::as_str) == Some("mftp"))
        .ok_or_else(|| AppError::custom(CustomErrorCode::AppDataNotMftpFile))?;
    validate_format(obj)?;
    Ok(obj.clone())
}

pub(super) fn validate_format(doc: &Map<String, Value>) -> AppResult<()> {
    if doc
        .get("format")
        .is_some_and(|format| !matches!(format.as_u64(), Some(1 | 2)))
    {
        return Err(AppError::custom(CustomErrorCode::AppDataFormatInvalid));
    }
    Ok(())
}

fn plain_sections(doc: &Map<String, Value>) -> Vec<ExportSection> {
    doc.get("sections")
        .and_then(Value::as_object)
        .map(|sections| {
            sections
                .keys()
                .filter_map(|key| section_from_key(key))
                .collect()
        })
        .unwrap_or_default()
}

impl Storage {
    /// Build the versioned export envelope for the requested sections.
    /// Adding a new exportable module only requires a new `ExportSection`
    /// variant plus match arms here and in `section_key`/`section_from_key`.
    pub fn export_sections_with_progress(
        &self,
        sections: &[ExportSection],
        mut on_progress: impl FnMut(BackupProgress),
    ) -> AppResult<Value> {
        let mut data = Map::new();
        let total = u32::try_from(sections.len()).unwrap_or(u32::MAX);
        for (index, section) in sections.iter().enumerate() {
            on_progress(BackupProgress {
                operation: BackupOperation::Export,
                stage: BackupStage::ReadingSection,
                section: Some(*section),
                completed_sections: Some(u32::try_from(index + 1).unwrap_or(u32::MAX)),
                total_sections: Some(total),
            });
            let value = match section {
                ExportSection::Music => json!(crate::modules::music::repository::MusicRepository(
                    self.clone()
                )
                .library()?),
                ExportSection::Vault => json!(
                    crate::modules::vault::repository::VaultRepository::new(self.clone()).list()?
                ),
                ExportSection::Hosts => json!(
                    crate::modules::hosts::repository::HostRepository::new(self.clone()).list()?
                ),
                ExportSection::Todo => crate::modules::todo::note_backup::export(self)?,
                ExportSection::Lan => json!(
                    crate::modules::lan_transfer::repository::LanRepository::new(self.clone())
                        .export()?
                ),
                ExportSection::AiTranslations => {
                    json!(crate::modules::poetry::translation_store::all(self)?)
                }
            };
            data.insert(section_key(*section).to_string(), value);
        }
        let format = if data.get("todo").is_some_and(Value::is_object) {
            2
        } else {
            1
        };
        let result = json!({
            "app": "mftp",
            "format": format,
            "exportedAt": now_ms(),
            "sections": data,
        });
        if serde_json::to_vec(&result)?.len() > MAX_BACKUP_PLAIN_BYTES {
            return Err(AppError::custom(CustomErrorCode::AppDataTooLarge));
        }
        Ok(result)
    }

    /// Serialize the export, optionally encrypting it with a password.
    #[cfg(test)]
    pub fn export_document(
        &self,
        sections: &[ExportSection],
        password: Option<&str>,
    ) -> AppResult<String> {
        self.export_document_with_progress(sections, password, |_| {})
    }

    pub fn export_document_with_progress(
        &self,
        sections: &[ExportSection],
        password: Option<&str>,
        mut on_progress: impl FnMut(BackupProgress),
    ) -> AppResult<String> {
        let plain = self.export_sections_with_progress(sections, &mut on_progress)?;
        let doc = match password {
            Some(password) if !password.is_empty() => {
                on_progress(BackupProgress {
                    operation: BackupOperation::Export,
                    stage: BackupStage::Encrypting,
                    section: None,
                    completed_sections: None,
                    total_sections: None,
                });
                encrypt_envelope(&plain, password)?
            }
            _ => plain,
        };
        on_progress(BackupProgress {
            operation: BackupOperation::Export,
            stage: BackupStage::Serializing,
            section: None,
            completed_sections: None,
            total_sections: None,
        });
        let raw = serde_json::to_string_pretty(&doc).map_err(AppError::from)?;
        if raw.len() > MAX_BACKUP_JSON_BYTES {
            return Err(AppError::custom(CustomErrorCode::AppDataTooLarge));
        }
        Ok(raw)
    }

    /// Detect whether a file is an mftp export and if it is encrypted.
    pub fn inspect_document(&self, raw: &str) -> AppResult<ImportPreview> {
        let doc = parse_document(raw)?;
        let encrypted = doc.get("encrypted").and_then(Value::as_bool) == Some(true);
        Ok(ImportPreview {
            encrypted,
            sections: if encrypted {
                Vec::new()
            } else {
                plain_sections(&doc)
            },
        })
    }
}

#[cfg(test)]
#[path = "export_tests.rs"]
mod tests;
