use crate::error::{AppError, AppResult};
use crate::modules::hosts::model::{auth_type_to_db, Host};
use crate::modules::keys::model::SshKey;
use rusqlite::{params, Connection, OptionalExtension};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{atomic::AtomicBool, Arc};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const DB_FILE: &str = "mftp.sqlite3";
pub(crate) mod activity;
mod data;
mod export;
mod helpers;
mod import;
mod reset;
pub(crate) mod secrets;
mod usage;

pub(crate) use helpers::{add_column_if_missing, bool_to_int, prepare_database};

use secrets::{host_password_aad, ssh_key_aad, SecretCipher};

#[derive(Clone)]
pub struct Storage {
    pub(crate) logs: Arc<crate::core::logging::LogService>,
    secrets: SecretCipher,
    root: PathBuf,
    db_path: PathBuf,
    reset_pending: Arc<AtomicBool>,
    activity_migrated: Arc<AtomicBool>,
}

pub fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

impl Storage {
    #[cfg(test)]
    pub fn new(root: PathBuf) -> AppResult<Self> {
        Self::with_secrets(root, SecretCipher::in_memory())
    }

    #[cfg(test)]
    pub(crate) fn with_secrets(root: PathBuf, secrets: SecretCipher) -> AppResult<Self> {
        let logs = crate::core::logging::LogService::open(root.join("logs"));
        Self::with_logs(root, logs, secrets)
    }

    pub(crate) fn with_logs(
        root: PathBuf,
        logs: Arc<crate::core::logging::LogService>,
        secrets: SecretCipher,
    ) -> AppResult<Self> {
        fs::create_dir_all(&root)?;
        let storage = Storage {
            logs,
            secrets,
            db_path: root.join(DB_FILE),
            root,
            reset_pending: Arc::new(AtomicBool::new(false)),
            activity_migrated: Arc::new(AtomicBool::new(false)),
        };
        prepare_database(&storage.db_path)?;
        storage.init_db()?;
        storage.init_reset_journal()?;
        storage.migrate_legacy_json()?;
        if let Err(error) = storage.migrate_activity_files() {
            crate::runtime_log!("Activity file migration pending: {}", error.code);
        }
        Ok(storage)
    }

    pub(super) fn conn(&self) -> AppResult<Connection> {
        let conn = Connection::open(&self.db_path)?;
        conn.busy_timeout(Duration::from_secs(5))?;
        // `synchronous`, `temp_store`, and `cache_size` are per-connection settings in SQLite;
        // configure them on every handle so WAL writes avoid redundant FULL fsyncs.
        conn.execute_batch(
            "PRAGMA foreign_keys = ON;
             PRAGMA synchronous = NORMAL;
             PRAGMA temp_store = MEMORY;
             PRAGMA cache_size = -8192;",
        )?;
        Ok(conn)
    }

    fn init_db(&self) -> AppResult<()> {
        let mut conn = self.conn()?;
        // Must run before the shared schema below creates `activity_logs`,
        // otherwise the rename guard can no longer tell old from new.
        activity::migrate_table_name(&conn)?;
        conn.execute_batch(
            r#"
            PRAGMA journal_mode = WAL;
            PRAGMA synchronous = NORMAL;

            CREATE TABLE IF NOT EXISTS app_meta (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS activity_logs (
                id TEXT PRIMARY KEY,
                created_at INTEGER NOT NULL,
                ip TEXT NOT NULL,
                request_type TEXT NOT NULL,
                result TEXT NOT NULL,
                detail TEXT,
                error_payload TEXT
            );

            CREATE INDEX IF NOT EXISTS idx_activity_logs_created_at
            ON activity_logs(created_at DESC);

            "#,
        )?;
        add_column_if_missing(
            &conn,
            "activity_logs",
            "source",
            "TEXT NOT NULL DEFAULT 'lan'",
        )?;
        activity::ensure_error_payload_column(&conn)?;
        activity::ensure_diagnostics_schema(&conn)?;
        crate::modules::translation::preferences::init(&mut conn)?;
        crate::modules::hosts::schema::init(&conn)?;
        crate::modules::keys::schema::init(&conn)?;
        crate::modules::ssh::known_hosts::init_schema(&conn)?;
        crate::modules::lan_transfer::schema::init(&mut conn)?;
        crate::modules::vault::schema::init(&conn)?;
        crate::modules::todo::schema::init(&mut conn)?;
        crate::modules::music::schema::init(&mut conn)?;
        crate::modules::ai::schema::init(&mut conn)?;
        #[cfg(desktop)]
        crate::modules::mcp::repository::init(&mut conn)?;
        Ok(())
    }

    fn hosts_file(&self) -> PathBuf {
        self.root.join("hosts.json")
    }

    fn keys_file(&self) -> PathBuf {
        self.root.join("keys.json")
    }

    fn legacy_keys_dir(&self) -> PathBuf {
        self.root.join("keys")
    }

    fn read_json<T: serde::de::DeserializeOwned + Default>(path: &Path) -> AppResult<T> {
        if !path.exists() {
            return Ok(T::default());
        }
        let raw = fs::read_to_string(path)?;
        if raw.trim().is_empty() {
            return Ok(T::default());
        }
        Ok(serde_json::from_str(&raw)?)
    }

    fn migration_done(&self, conn: &Connection) -> AppResult<bool> {
        let value: Option<String> = conn
            .query_row(
                "SELECT value FROM app_meta WHERE key = 'legacy_json_migrated'",
                [],
                |row| row.get(0),
            )
            .optional()?;
        Ok(value.as_deref() == Some("1"))
    }

    fn set_migration_done(&self, conn: &Connection) -> AppResult<()> {
        conn.execute(
            "INSERT INTO app_meta(key, value) VALUES('legacy_json_migrated', '1')
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            [],
        )?;
        Ok(())
    }

    fn migrate_legacy_json(&self) -> AppResult<()> {
        let mut conn = self.conn()?;
        if self.migration_done(&conn)? {
            return Ok(());
        }

        let existing_hosts: i64 =
            conn.query_row("SELECT COUNT(*) FROM hosts", [], |row| row.get(0))?;
        let existing_keys: i64 =
            conn.query_row("SELECT COUNT(*) FROM ssh_keys", [], |row| row.get(0))?;
        if existing_hosts > 0 || existing_keys > 0 {
            self.set_migration_done(&conn)?;
            return Ok(());
        }

        let hosts: Vec<Host> = Self::read_json(&self.hosts_file())?;
        let keys: Vec<SshKey> = Self::read_json(&self.keys_file())?;
        let tx = conn.transaction()?;

        for (index, host) in hosts.iter().enumerate() {
            let encrypted_password = self
                .secrets
                .encrypt_opt(&host_password_aad(&host.id), host.password.as_deref())?;
            tx.execute(
                r#"
                INSERT OR IGNORE INTO hosts(
                    id, label, host, port, username, auth_type, password, key_id,
                    default_path, sort_order, created_at, updated_at
                )
                VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
                "#,
                params![
                    host.id,
                    host.label,
                    host.host,
                    host.port,
                    host.username,
                    auth_type_to_db(host.auth_type.clone()),
                    encrypted_password,
                    host.key_id,
                    host.default_path,
                    index as i64,
                    host.created_at,
                    host.updated_at,
                ],
            )?;
        }

        for key in keys {
            let key_path = self.legacy_keys_dir().join(&key.filename);
            // The IO error keeps its own external code; the context and the
            // key file name (never the absolute path) aid diagnosis.
            let private_key = fs::read_to_string(&key_path).map_err(|error| {
                AppError::from_io(&error)
                    .context("failed to migrate legacy SSH key")
                    .with_arg("filename", &key.filename)
            })?;
            let encrypted_key = self.secrets.encrypt(&ssh_key_aad(&key.id), &private_key)?;
            tx.execute(
                r#"
                INSERT OR IGNORE INTO ssh_keys(
                    id, label, filename, private_key, has_passphrase, created_at
                )
                VALUES(?1, ?2, ?3, ?4, ?5, ?6)
                "#,
                params![
                    key.id,
                    key.label,
                    key.filename,
                    encrypted_key,
                    bool_to_int(key.has_passphrase),
                    key.created_at,
                ],
            )?;
        }

        tx.execute(
            "INSERT INTO app_meta(key, value) VALUES('legacy_json_migrated', '1')",
            [],
        )?;
        tx.commit()?;
        Ok(())
    }

    #[cfg(any(desktop, test))]
    pub fn db_path(&self) -> &Path {
        &self.db_path
    }

    pub(crate) fn root_path(&self) -> &Path {
        &self.root
    }

    pub(crate) fn secrets(&self) -> &SecretCipher {
        &self.secrets
    }

    pub(crate) fn clear_secret_key(&self) -> AppResult<()> {
        self.secrets.clear()
    }

    #[cfg(target_os = "android")]
    pub(crate) fn clear_secret_cache(&self) {
        self.secrets.clear_cache();
    }
}
