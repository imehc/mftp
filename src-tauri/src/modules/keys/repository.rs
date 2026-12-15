use super::model::SshKey;
use crate::error::{AppError, AppResult, CustomErrorCode};
use crate::storage::secrets::{ssh_key_aad, SecretCipher, ENCRYPTED_PREFIX};
use crate::storage::{bool_to_int, now_ms, Storage};
use rusqlite::{params, Connection, OptionalExtension, Row};
use std::fs;
use std::path::Path;

fn ssh_key_from_row(row: &Row) -> rusqlite::Result<SshKey> {
    let has_passphrase: i64 = row.get(3)?;
    Ok(SshKey {
        id: row.get(0)?,
        label: row.get(1)?,
        filename: row.get(2)?,
        has_passphrase: has_passphrase != 0,
        created_at: row.get(4)?,
    })
}

fn migrate_plaintext_keys(
    conn: &mut Connection,
    secrets: &SecretCipher,
    pending: &[(String, String)],
) {
    let mut encrypted = Vec::with_capacity(pending.len());
    for (id, plain) in pending {
        match secrets.encrypt(&ssh_key_aad(id), plain) {
            Ok(ciphertext) => encrypted.push((id.as_str(), ciphertext, plain.as_str())),
            Err(error) => {
                crate::runtime_log!("ssh key encryption migration deferred: {}", error.code);
                return;
            }
        }
    }
    let mut write = || -> AppResult<()> {
        let tx = conn.transaction()?;
        for (id, ciphertext, plain) in &encrypted {
            tx.execute(
                "UPDATE ssh_keys SET private_key = ?2 WHERE id = ?1 AND private_key = ?3",
                params![id, ciphertext, plain],
            )?;
        }
        tx.commit()?;
        Ok(())
    };
    if let Err(error) = write() {
        crate::runtime_log!("ssh key encryption migration deferred: {}", error.code);
    }
}

#[derive(Clone)]
pub(crate) struct KeyRepository {
    storage: Storage,
}

impl KeyRepository {
    pub(crate) fn new(storage: Storage) -> Self {
        Self { storage }
    }

    pub(crate) fn list(&self) -> AppResult<Vec<SshKey>> {
        let mut conn = self.storage.conn()?;
        let keys = {
            let mut stmt = conn.prepare(
                r#"
                SELECT id, label, filename, has_passphrase, created_at
                FROM ssh_keys
                ORDER BY created_at ASC
                "#,
            )?;
            let rows = stmt
                .query_map([], ssh_key_from_row)?
                .collect::<Result<Vec<_>, _>>()?;
            rows
        };
        // Lazily upgrade any legacy plaintext private keys when the key manager
        // is opened; already-encrypted rows skip the credential store completely.
        let prefix_pattern = format!("{ENCRYPTED_PREFIX}%");
        let plaintext_keys = {
            let mut stmt = conn.prepare(
                "SELECT id, private_key FROM ssh_keys WHERE private_key != '' AND private_key NOT LIKE ?1",
            )?;
            let rows = stmt
                .query_map(params![prefix_pattern], |row| {
                    Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
                })?
                .collect::<Result<Vec<_>, _>>()?;
            rows
        };
        if !plaintext_keys.is_empty() {
            migrate_plaintext_keys(&mut conn, self.storage.secrets(), &plaintext_keys);
        }
        Ok(keys)
    }

    pub(crate) fn private_key(&self, id: &str) -> AppResult<String> {
        let mut conn = self.storage.conn()?;
        let stored: String = conn
            .query_row(
                "SELECT private_key FROM ssh_keys WHERE id = ?1",
                params![id],
                |row| row.get(0),
            )
            .optional()?
            .ok_or_else(|| AppError::custom(CustomErrorCode::KeyNotFound).with_arg("id", id))?;
        let secrets = self.storage.secrets();
        let (plain, needs_migration) = secrets.decrypt(&ssh_key_aad(id), &stored)?;
        if needs_migration {
            migrate_plaintext_keys(&mut conn, secrets, &[(id.to_string(), plain.clone())]);
        }
        Ok(plain)
    }

    pub(crate) fn import(
        &self,
        label: String,
        source_path: &str,
        has_passphrase: bool,
    ) -> AppResult<SshKey> {
        let private_key = fs::read_to_string(source_path)?;
        let id = uuid::Uuid::new_v4().to_string();
        let filename = Path::new(source_path)
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or("id_key")
            .to_string();
        let key = SshKey {
            id,
            label,
            filename,
            has_passphrase,
            created_at: now_ms(),
        };
        let stored_key = self
            .storage
            .secrets()
            .encrypt(&ssh_key_aad(&key.id), &private_key)?;
        let conn = self.storage.conn()?;
        conn.execute(
            r#"
            INSERT INTO ssh_keys(
                id, label, filename, private_key, has_passphrase, created_at
            )
            VALUES(?1, ?2, ?3, ?4, ?5, ?6)
            "#,
            params![
                key.id,
                key.label,
                key.filename,
                stored_key,
                bool_to_int(key.has_passphrase),
                key.created_at,
            ],
        )?;
        Ok(key)
    }

    pub(crate) fn delete(&self, id: &str) -> AppResult<()> {
        let conn = self.storage.conn()?;
        conn.execute("DELETE FROM ssh_keys WHERE id = ?1", params![id])?;
        Ok(())
    }
}
