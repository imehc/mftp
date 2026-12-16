//! Disposable index of authenticated summaries. Discovery owns all paths.
use std::collections::HashSet;
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use rusqlite::{Connection, OpenFlags, OptionalExtension};
use serde::{de::DeserializeOwned, Serialize};

use crate::error::AppResult;
use crate::storage::secrets::{SecretCipher, ENCRYPTED_PREFIX};

use super::model::AgentSessionSummary;

const FILE: &str = "agent-sessions.sqlite3";
const VERSION: &str = "agent-sessions:v1";
const MAX_ENTRY: usize = 2 * 1024 * 1024;

pub(super) struct Cache {
    root: PathBuf,
    cipher: SecretCipher,
}

impl Cache {
    pub fn new(root: PathBuf, cipher: SecretCipher) -> Self {
        Self { root, cipher }
    }

    pub fn bytes(&self) -> AppResult<u64> {
        let mut total = 0u64;
        for suffix in ["", "-journal", "-wal", "-shm"] {
            let mut path = self.root.join(FILE).into_os_string();
            path.push(suffix);
            match fs::metadata(path) {
                Ok(meta) => total = total.saturating_add(meta.len()),
                Err(err) if err.kind() == std::io::ErrorKind::NotFound => {}
                Err(err) => return Err(err.into()),
            }
        }
        Ok(total)
    }

    pub fn clear(&self) -> AppResult<()> {
        for suffix in ["-journal", "-wal", "-shm", ""] {
            let mut path = self.root.join(FILE).into_os_string();
            path.push(suffix);
            match fs::remove_file(path) {
                Ok(()) => {}
                Err(err) if err.kind() == std::io::ErrorKind::NotFound => {}
                Err(err) => return Err(err.into()),
            }
        }
        Ok(())
    }

    fn open(&self) -> rusqlite::Result<Connection> {
        let root = self
            .root
            .canonicalize()
            .map_err(|_| rusqlite::Error::InvalidPath(self.root.clone()))?;
        let db = Connection::open_with_flags(
            root.join(FILE),
            OpenFlags::SQLITE_OPEN_READ_WRITE
                | OpenFlags::SQLITE_OPEN_CREATE
                | OpenFlags::SQLITE_OPEN_NOFOLLOW,
        )?;
        db.busy_timeout(Duration::from_millis(50))?;
        db.execute_batch(
            "PRAGMA trusted_schema=OFF;
            CREATE TABLE IF NOT EXISTS summaries (
                key TEXT PRIMARY KEY, sealed TEXT NOT NULL
            ) WITHOUT ROWID;",
        )?;
        Ok(db)
    }

    fn connect(&self) -> Option<Connection> {
        fs::create_dir_all(&self.root).ok()?;
        match self.open() {
            Ok(db) => Some(db),
            Err(err)
                if matches!(
                    err.sqlite_error_code(),
                    Some(rusqlite::ErrorCode::DatabaseCorrupt | rusqlite::ErrorCode::NotADatabase)
                ) =>
            {
                self.clear().ok()?;
                self.open().ok()
            }
            Err(_) => None,
        }
    }
}

// One connection per scan. No transaction is held across transcript reads.
#[derive(Default)]
pub(super) struct ScanCache {
    db: Option<Connection>,
    cipher: Option<SecretCipher>,
    seen: HashSet<String>,
    pending: Vec<(String, String)>,
}

impl ScanCache {
    pub fn start(cache: Option<&Cache>) -> Self {
        Self {
            db: cache.and_then(Cache::connect),
            cipher: cache.map(|c| c.cipher.clone()),
            ..Self::default()
        }
    }

    fn get<T: DeserializeOwned>(&mut self, key: &str, revision: &str) -> Option<T> {
        let db = self.db.as_ref()?;
        self.seen.insert(key.to_owned());
        let sealed: String = db
            .prepare_cached("SELECT sealed FROM summaries WHERE key=?1 AND length(sealed)<=?2")
            .ok()?
            .query_row((key, MAX_ENTRY as i64), |row| row.get(0))
            .optional()
            .ok()??;
        if !sealed.starts_with(ENCRYPTED_PREFIX) {
            return None;
        }
        let (plain, _) = self
            .cipher
            .as_ref()?
            .decrypt(&format!("{VERSION}:{key}:{revision}"), &sealed)
            .ok()?;
        serde_json::from_str(&plain).ok()
    }

    fn put(&mut self, key: &str, revision: &str, value: impl Serialize) {
        if self.db.is_none() {
            return;
        }
        let Some(cipher) = &self.cipher else { return };
        let Ok(plain) = serde_json::to_string(&value) else {
            return;
        };
        if plain.len() > MAX_ENTRY / 2 {
            return;
        }
        match cipher.encrypt(&format!("{VERSION}:{key}:{revision}"), &plain) {
            Ok(data) => {
                self.seen.insert(key.to_owned());
                self.pending.push((key.to_owned(), data));
            }
            // Never repeatedly prompt for a locked credential store.
            Err(_) => self.cipher = None,
        }
    }

    pub fn summary(&mut self, key: &str, revision: &str) -> Option<(AgentSessionSummary, bool)> {
        let (summary, visible): (AgentSessionSummary, bool) = self.get(key, revision)?;
        (summary.key == key && summary.revision == revision).then_some((summary, visible))
    }

    pub fn save_summary(&mut self, summary: &AgentSessionSummary, visible: bool) {
        self.put(&summary.key, &summary.revision, (summary, visible));
    }

    pub fn sessions(&mut self, key: &str, revision: &str) -> Option<Vec<String>> {
        self.get(key, revision)
    }

    pub fn save_sessions(&mut self, key: &str, revision: &str, ids: &[String]) {
        self.put(key, revision, ids);
    }

    pub fn retain(&mut self, key: &str) {
        self.seen.insert(key.to_owned());
    }

    pub fn finish(self, complete: bool, cancel: &AtomicBool) -> rusqlite::Result<()> {
        let Some(mut db) = self.db else { return Ok(()) };
        if self.cipher.is_none() || cancel.load(Ordering::Acquire) {
            return Ok(());
        }
        let tx = db.transaction()?;
        if complete {
            let mut keys = tx.prepare("SELECT key FROM summaries")?;
            let obsolete = keys
                .query_map([], |row| row.get::<_, String>(0))?
                .filter(|k| k.as_ref().is_ok_and(|key| !self.seen.contains(key)))
                .collect::<rusqlite::Result<Vec<_>>>()?;
            for key in obsolete {
                tx.execute("DELETE FROM summaries WHERE key=?1", [key])?;
            }
        }
        for item in self.pending {
            if cancel.load(Ordering::Acquire) {
                return Ok(());
            }
            tx.prepare_cached("INSERT OR REPLACE INTO summaries VALUES (?1,?2)")?
                .execute(item)?;
        }
        if !cancel.load(Ordering::Acquire) {
            tx.commit()?;
        }
        Ok(())
    }
}
