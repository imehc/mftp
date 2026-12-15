use super::model::{VaultEntry, VaultEntryInput};
use crate::error::{AppError, AppResult, CustomErrorCode};
use crate::storage::secrets::{vault_password_aad, SecretCipher};
use crate::storage::{now_ms, Storage};
use rusqlite::{params, Connection, OptionalExtension, Row};

const SELECT_COLUMNS: &str =
    "id, title, url, username, password, category, notes, created_at, updated_at";

fn row_to_entry(row: &Row) -> rusqlite::Result<VaultEntry> {
    Ok(VaultEntry {
        id: row.get(0)?,
        title: row.get(1)?,
        url: row.get(2)?,
        username: row.get(3)?,
        password: row.get(4)?,
        category: row.get(5)?,
        notes: row.get(6)?,
        created_at: row.get(7)?,
        updated_at: row.get(8)?,
    })
}

fn migrate_plaintext_passwords(
    conn: &mut Connection,
    secrets: &SecretCipher,
    pending: &[(String, String)],
) {
    let mut encrypted = Vec::with_capacity(pending.len());
    for (id, plain) in pending {
        match secrets.encrypt(&vault_password_aad(id), plain) {
            Ok(ciphertext) => encrypted.push((id.as_str(), ciphertext, plain.as_str())),
            Err(error) => {
                crate::runtime_log!(
                    "vault password encryption migration deferred: {}",
                    error.code
                );
                return;
            }
        }
    }
    let mut write = || -> AppResult<()> {
        let tx = conn.transaction()?;
        for (id, ciphertext, plain) in &encrypted {
            // Compare-and-swap against the legacy plaintext so a concurrent edit
            // cannot be overwritten by an opportunistic migration.
            tx.execute(
                "UPDATE vault_entries SET password = ?2 WHERE id = ?1 AND password = ?3",
                params![id, ciphertext, plain],
            )?;
        }
        tx.commit()?;
        Ok(())
    };
    if let Err(error) = write() {
        crate::runtime_log!(
            "vault password encryption migration deferred: {}",
            error.code
        );
    }
}

#[derive(Clone)]
pub(crate) struct VaultRepository {
    storage: Storage,
}

impl VaultRepository {
    pub(crate) fn new(storage: Storage) -> Self {
        Self { storage }
    }

    pub(crate) fn list(&self) -> AppResult<Vec<VaultEntry>> {
        let mut conn = self.storage.conn()?;
        let raw_rows = {
            let mut stmt = conn.prepare(&format!(
                "SELECT {SELECT_COLUMNS} FROM vault_entries ORDER BY sort_order ASC, updated_at DESC"
            ))?;
            let rows = stmt
                .query_map([], row_to_entry)?
                .collect::<Result<Vec<_>, _>>()?;
            rows
        };
        let secrets = self.storage.secrets();
        let mut entries = Vec::with_capacity(raw_rows.len());
        let mut pending_migration = Vec::new();
        for mut entry in raw_rows {
            let (password, needs_migration) =
                secrets.decrypt_opt(&vault_password_aad(&entry.id), entry.password)?;
            if needs_migration {
                if let Some(plain) = &password {
                    pending_migration.push((entry.id.clone(), plain.clone()));
                }
            }
            entry.password = password;
            entries.push(entry);
        }
        if !pending_migration.is_empty() {
            migrate_plaintext_passwords(&mut conn, secrets, &pending_migration);
        }
        Ok(entries)
    }

    pub(crate) fn create(&self, input: VaultEntryInput) -> AppResult<VaultEntry> {
        let now = now_ms();
        let entry = VaultEntry {
            id: uuid::Uuid::new_v4().to_string(),
            title: input.title,
            url: input.url,
            username: input.username,
            password: input.password,
            category: input.category,
            notes: input.notes,
            created_at: now,
            updated_at: now,
        };
        let stored_password = self
            .storage
            .secrets()
            .encrypt_opt(&vault_password_aad(&entry.id), entry.password.as_deref())?;
        let conn = self.storage.conn()?;
        // New entries go to the top, matching the list UI which prepends them.
        let sort_order: i64 = conn.query_row(
            "SELECT COALESCE(MIN(sort_order), 1) - 1 FROM vault_entries",
            [],
            |row| row.get(0),
        )?;
        conn.execute(
            r#"
            INSERT INTO vault_entries(
                id, title, url, username, password, category, notes, sort_order,
                created_at, updated_at
            ) VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
            "#,
            params![
                entry.id,
                entry.title,
                entry.url,
                entry.username,
                stored_password,
                entry.category,
                entry.notes,
                sort_order,
                entry.created_at,
                entry.updated_at,
            ],
        )?;
        Ok(entry)
    }

    pub(crate) fn update(&self, id: &str, input: VaultEntryInput) -> AppResult<VaultEntry> {
        let stored_password = self
            .storage
            .secrets()
            .encrypt_opt(&vault_password_aad(id), input.password.as_deref())?;
        let conn = self.storage.conn()?;
        let updated = conn.execute(
            r#"
            UPDATE vault_entries SET
                title = ?2,
                url = ?3,
                username = ?4,
                password = ?5,
                category = ?6,
                notes = ?7,
                updated_at = ?8
            WHERE id = ?1
            "#,
            params![
                id,
                input.title,
                input.url,
                input.username,
                stored_password,
                input.category,
                input.notes,
                now_ms(),
            ],
        )?;
        if updated == 0 {
            return Err(AppError::custom(CustomErrorCode::VaultEntryNotFound));
        }
        let mut entry = conn
            .query_row(
                &format!("SELECT {SELECT_COLUMNS} FROM vault_entries WHERE id = ?1"),
                params![id],
                row_to_entry,
            )
            .optional()?
            .ok_or_else(|| AppError::custom(CustomErrorCode::VaultEntryNotFound))?;
        let (password, _) = self
            .storage
            .secrets()
            .decrypt_opt(&vault_password_aad(&entry.id), entry.password)?;
        entry.password = password;
        Ok(entry)
    }

    pub(crate) fn reorder(&self, ordered_ids: Vec<String>) -> AppResult<Vec<VaultEntry>> {
        let mut conn = self.storage.conn()?;
        let tx = conn.transaction()?;
        for (index, id) in ordered_ids.iter().enumerate() {
            let changed = tx.execute(
                "UPDATE vault_entries SET sort_order = ?2 WHERE id = ?1",
                params![id, index as i64],
            )?;
            if changed == 0 {
                return Err(
                    AppError::custom(CustomErrorCode::VaultEntryNotFound).with_arg("id", id)
                );
            }
        }
        tx.commit()?;
        self.list()
    }

    pub(crate) fn delete(&self, id: &str) -> AppResult<()> {
        let conn = self.storage.conn()?;
        conn.execute("DELETE FROM vault_entries WHERE id = ?1", params![id])?;
        Ok(())
    }
}
