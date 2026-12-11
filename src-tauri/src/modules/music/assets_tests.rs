use super::{
    assets::{
        default_display_name, file_name_for_key, finalize_part, part_path, validate_display_name,
        validate_file_name, validate_track_key, MAX_CACHE_ENTRIES,
    },
    assets_repo::{LocalAudioKind, MusicAssetRepository},
    model::*,
    repository::MusicRepository,
    schema,
};
use crate::storage::Storage;
use rusqlite::Connection;
use std::{collections::HashSet, fs, path::PathBuf};

struct Fixture {
    root: PathBuf,
    storage: Storage,
    repo: MusicAssetRepository,
}

impl Fixture {
    fn new(name: &str) -> Self {
        let root =
            std::env::temp_dir().join(format!("mftp-music-assets-{name}-{}", uuid::Uuid::new_v4()));
        let storage = Storage::new(root.clone()).expect("storage");
        let repo = MusicAssetRepository(storage.clone());
        Self {
            root,
            storage,
            repo,
        }
    }

    fn write_download(&self, track: &MusicTrack, bytes: &[u8]) -> MusicDownload {
        let paths = self.repo.paths();
        paths.ensure_downloads_dir().expect("downloads dir");
        let file_name = file_name_for_key(&track.key());
        let target = paths.download_path(&file_name).expect("download path");
        let part = part_path(&target);
        fs::write(&part, bytes).expect("write part");
        let size = finalize_part(&part, &target).expect("finalize");
        self.repo
            .upsert_download(track, None, &file_name, size)
            .expect("upsert download")
    }

    fn write_cache(&self, track: &MusicTrack, bytes: &[u8]) -> Vec<PathBuf> {
        let paths = self.repo.paths();
        paths.ensure_cache_dir().expect("cache dir");
        let file_name = file_name_for_key(&track.key());
        let target = paths.cache_path(&file_name).expect("cache path");
        let part = part_path(&target);
        fs::write(&part, bytes).expect("write part");
        let size = finalize_part(&part, &target).expect("finalize");
        let evicted = self
            .repo
            .record_cache_and_evict(track, &file_name, size)
            .expect("record cache");
        for path in &evicted {
            let _ = fs::remove_file(path);
        }
        evicted
    }
}

impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.root);
    }
}

fn sample_track(page: u32, title: &str, creator: &str) -> MusicTrack {
    MusicTrack {
        source: MusicSource::Bilibili,
        video_id: "BV1xx411c7mD".into(),
        part_id: format!("{}", 100 + page),
        title: title.into(),
        creator: creator.into(),
        artwork_url: String::new(),
        duration_seconds: 180.0,
        page,
    }
}

#[test]
fn schema_migrates_from_v1_to_v2_idempotently_and_preserves_music_data() {
    let mut conn = Connection::open_in_memory().expect("memory db");
    conn.execute_batch(
        "CREATE TABLE app_meta(key TEXT PRIMARY KEY, value TEXT NOT NULL);
         CREATE TABLE music_data(key TEXT PRIMARY KEY, value TEXT NOT NULL);
         INSERT INTO app_meta(key, value) VALUES('music_schema_version', '1');
         INSERT INTO music_data(key, value) VALUES('library', '{\"favorites\":[],\"playlists\":[],\"history\":[]}');",
    )
    .expect("seed v1");
    schema::init(&mut conn).expect("migrate v1 -> v2");
    schema::init(&mut conn).expect("idempotent v2");
    let version: String = conn
        .query_row(
            "SELECT value FROM app_meta WHERE key='music_schema_version'",
            [],
            |row| row.get(0),
        )
        .expect("version");
    assert_eq!(version, "2");
    let saved: String = conn
        .query_row(
            "SELECT value FROM music_data WHERE key='library'",
            [],
            |r| r.get(0),
        )
        .expect("preserved library");
    assert!(saved.contains("favorites"));
    let count: i64 = conn
        .query_row("SELECT COUNT(*) FROM music_downloads", [], |r| r.get(0))
        .expect("downloads table");
    assert_eq!(count, 0);
}

#[test]
fn validators_reject_path_traversal_and_illegal_names() {
    assert!(validate_file_name("../escape.m4a").is_err());
    assert!(validate_file_name("short.m4a").is_err());
    assert!(validate_file_name(&file_name_for_key("bilibili:BV1xx411c7mD:1")).is_ok());

    assert!(validate_track_key("bilibili:BV1xx411c7mD:1").is_ok());
    assert!(validate_track_key("bilibili:invalid:1").is_err());
    assert!(validate_track_key("other:BV1xx411c7mD:1").is_err());

    assert!(validate_display_name("   ").is_err());
    assert!(validate_display_name("bad/name").is_err());
    assert!(validate_display_name("bad\\name").is_err());
    assert!(validate_display_name("bad\nname").is_err());
    assert!(validate_display_name(&"a".repeat(121)).is_err());
    assert_eq!(
        validate_display_name("  晴天 (Live)  ").expect("valid name"),
        "晴天 (Live)"
    );
    assert_eq!(default_display_name("周杰伦 / 晴天"), "周杰伦 晴天");
}

#[test]
fn rename_updates_display_name_only_and_prioritizes_local_search() {
    let f = Fixture::new("rename-search");
    let t1 = sample_track(1, "Original Alpha", "Artist A");
    let t2 = sample_track(2, "Morning Song", "Jay Chou");
    let t3 = sample_track(3, "Beta Track", "Someone");

    let d1 = f.write_download(&t1, b"audio-1");
    let _d2 = f.write_download(&t2, b"audio-2");
    let _d3 = f.write_download(&t3, b"audio-3");
    assert_eq!(d1.display_name, "Original Alpha");

    let renamed = f
        .repo
        .rename_download(&t1.key(), "晴天 珍藏版")
        .expect("rename");
    assert_eq!(renamed.display_name, "晴天 珍藏版");
    assert_eq!(renamed.track.title, "Original Alpha");
    assert_eq!(
        f.repo.display_name_for(&t1.key()).expect("display name"),
        Some("晴天 珍藏版".into())
    );

    // Physical filename remains SHA-256 of stable key.
    let expected_file = f
        .repo
        .paths()
        .download_path(&file_name_for_key(&t1.key()))
        .expect("path");
    assert!(expected_file.exists());

    // Search matches renamed display name, original title, and creator.
    let by_renamed = f.repo.search_downloads("晴天").expect("search renamed");
    assert_eq!(by_renamed.len(), 1);
    assert_eq!(by_renamed[0].key(), t1.key());

    let by_original = f.repo.search_downloads("alpha").expect("search original");
    assert_eq!(by_original.len(), 1);
    assert_eq!(by_original[0].key(), t1.key());

    let by_creator = f.repo.search_downloads("jay").expect("search creator");
    assert_eq!(by_creator.len(), 1);
    assert_eq!(by_creator[0].key(), t2.key());

    // Exact/prefix display name matches rank ahead of creator/original matches.
    f.repo
        .rename_download(&t3.key(), "Jay")
        .expect("rename exact");
    let ranked = f.repo.search_downloads("jay").expect("ranked search");
    assert_eq!(ranked.len(), 2);
    assert_eq!(ranked[0].key(), t3.key());
    assert_eq!(ranked[1].key(), t2.key());
}

#[test]
fn cache_enforces_lru_50_limit_and_promotion_preserves_downloads() {
    let f = Fixture::new("lru-promote");
    for page in 1..=(MAX_CACHE_ENTRIES as u32 + 5) {
        let track = sample_track(page, &format!("Song {page}"), "UP");
        f.write_cache(&track, format!("payload-{page}").as_bytes());
        // Guarantee monotonic timestamps if clock ticks coarsely.
        let conn = f.storage.conn().expect("conn");
        conn.execute(
            "UPDATE music_cache SET cached_at=?1, last_used_at=?1 WHERE track_key=?2",
            rusqlite::params![i64::from(page) * 1000, track.key()],
        )
        .expect("stamp");
    }
    // Re-insert the newest track to trigger eviction under deterministic timestamps.
    let last = sample_track(MAX_CACHE_ENTRIES as u32 + 5, "Song 55", "UP");
    f.write_cache(&last, b"payload-55");

    let snap = f.repo.downloads_snapshot().expect("snapshot");
    assert_eq!(snap.cache_count as usize, MAX_CACHE_ENTRIES);
    // Pages 1..=5 should have been evicted.
    for evicted_page in 1..=5u32 {
        let key = sample_track(evicted_page, "", "").key();
        assert!(!snap.cached_keys.contains(&key));
        let path = f
            .repo
            .paths()
            .cache_path(&file_name_for_key(&key))
            .expect("path");
        assert!(!path.exists());
    }

    // Promote cached track #55 to permanent download with zero network.
    let file_name = file_name_for_key(&last.key());
    let (size, removed_cache) = f
        .repo
        .paths()
        .promote_cache_to_download(&file_name, false)
        .expect("promote");
    assert!(removed_cache);
    let download = f
        .repo
        .upsert_download(&last, None, &file_name, size)
        .expect("upsert");
    assert_eq!(download.size_bytes, b"payload-55".len() as u64);

    // Local audio resolution prefers download over cache.
    let local = f
        .repo
        .resolve_local_audio(&last.key())
        .expect("resolve")
        .expect("found");
    assert_eq!(local.kind, LocalAudioKind::Download);

    // Clearing music cache deletes cache files/rows but preserves downloads & favorites.
    let music_repo = MusicRepository(f.storage.clone());
    music_repo
        .mutate(MusicLibraryAction::Favorite {
            track: last.clone(),
            favorite: true,
        })
        .expect("favorite");
    let before = f.storage.app_data_usage().expect("usage before");
    assert!(before.music_downloads_bytes > 0);
    assert!(before.music_cache_bytes > 0);
    assert_eq!(
        before.total_bytes,
        before.main_database_bytes
            + before.poetry_database_bytes
            + before.translation_model_bytes
            + before.keys_bytes
            + before.music_downloads_bytes
            + before.music_cache_bytes
            + before.cache_bytes
    );

    f.storage.clear_music_cache().expect("clear music cache");
    let after = f.storage.app_data_usage().expect("usage after");
    assert_eq!(after.music_cache_bytes, 0);
    assert_eq!(after.music_downloads_bytes, before.music_downloads_bytes);
    assert!(f
        .repo
        .get_download(&last.key())
        .expect("still downloaded")
        .is_some());
    assert_eq!(
        music_repo
            .library()
            .expect("favorites preserved")
            .favorites
            .len(),
        1
    );

    // Stale .part cleanup ignores active parts and removes orphans.
    let dl_dir = f.repo.paths().ensure_downloads_dir().expect("dir");
    let stale = dl_dir.join("orphan.part");
    let active = dl_dir.join("active.part");
    fs::write(&stale, b"1").expect("stale");
    fs::write(&active, b"2").expect("active");
    let mut keep = HashSet::new();
    keep.insert(active.clone());
    f.repo.paths().cleanup_stale_parts(&keep);
    assert!(!stale.exists());
    assert!(active.exists());
}

#[test]
fn batch_delete_downloads_removes_only_selected_records_and_files() {
    let f = Fixture::new("batch-delete");
    let t1 = sample_track(1, "One", "UP");
    let t2 = sample_track(2, "Two", "UP");
    let t3 = sample_track(3, "Three", "UP");
    f.write_download(&t1, b"a");
    f.write_download(&t2, b"b");
    f.write_download(&t3, b"c");

    let paths = f
        .repo
        .delete_downloads(&[t1.key(), t3.key()])
        .expect("batch delete");
    assert_eq!(paths.len(), 2);
    for path in paths {
        fs::remove_file(path).expect("remove file");
    }
    let snap = f.repo.downloads_snapshot().expect("snapshot");
    assert_eq!(snap.downloads.len(), 1);
    assert_eq!(snap.downloads[0].track.key(), t2.key());
}
