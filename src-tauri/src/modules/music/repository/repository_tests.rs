use super::*;

pub(super) fn track(page: u32) -> MusicTrack {
    MusicTrack {
        source: MusicSource::Bilibili,
        video_id: "BV1xx411c7mD".into(),
        part_id: "123".into(),
        title: "Title".into(),
        creator: "UP".into(),
        artwork_url: String::new(),
        duration_seconds: 120.0,
        page,
    }
}

#[test]
fn identity_is_stable_across_resolution_and_distinct_across_parts() {
    let mut first = track(1);
    let key = first.key();
    first.part_id = "456".into();
    assert_eq!(key, first.key());
    assert_ne!(key, track(2).key());
    first.artwork_url = "https://example.com/token?key=secret".into();
    assert!(validate_track(&first).is_err());
}

#[test]
fn persistence_is_atomic_deduplicated_and_restores_paused() {
    let root = std::env::temp_dir().join(format!("mftp-music-test-{}", uuid::Uuid::new_v4()));
    let storage = Storage::new(root.clone()).expect("storage");
    let repository = MusicRepository(storage.clone());
    for _ in 0..2 {
        repository
            .mutate(MusicLibraryAction::Favorite {
                track: track(1),
                favorite: true,
            })
            .expect("favorite");
    }
    assert_eq!(repository.library().expect("library").favorites.len(), 1);
    repository
        .mutate(MusicLibraryAction::CreatePlaylist {
            name: "  Playlist  ".into(),
        })
        .expect("playlist");
    let id = repository.library().expect("library").playlists[0]
        .id
        .clone();
    repository
        .mutate(MusicLibraryAction::AddToPlaylist {
            id: id.clone(),
            track: track(1),
        })
        .expect("add");
    assert!(repository
        .mutate(MusicLibraryAction::ReorderPlaylist {
            id,
            keys: vec!["missing".into()]
        })
        .is_err());
    assert_eq!(
        repository.library().expect("library").playlists[0]
            .tracks
            .len(),
        1
    );
    let state = MusicSnapshot {
        queue: vec![
            MusicQueueEntry {
                id: "entry".into(),
                track: track(1),
            },
            MusicQueueEntry {
                id: "duplicate".into(),
                track: track(1),
            },
            MusicQueueEntry {
                id: "part-two".into(),
                track: track(2),
            },
        ],
        current_id: Some("duplicate".into()),
        status: MusicStatus::Playing,
        position: 25.0,
        ..Default::default()
    };
    repository.save(&state).expect("save");
    let restored = repository.restore().expect("restore");
    assert_eq!(restored.status, MusicStatus::Paused);
    assert_eq!(restored.position, 25.0);
    assert_eq!(restored.queue.len(), 2);
    assert_eq!(restored.current_id.as_deref(), Some("entry"));
    assert_eq!(restored.volume, 1.0);
    storage.reset_database().expect("reset");
    assert!(repository.library().expect("cleared").favorites.is_empty());
    drop(repository);
    drop(storage);
    std::fs::remove_dir_all(root).expect("cleanup");
}

#[test]
fn import_validates_before_mutation() {
    let mut conn = Connection::open_in_memory().expect("database");
    conn.execute_batch("CREATE TABLE app_meta(key TEXT PRIMARY KEY,value TEXT NOT NULL)")
        .expect("meta");
    super::super::schema::init(&mut conn).expect("schema");
    super::super::schema::init(&mut conn).expect("idempotent schema");
    let library = MusicLibrary {
        favorites: vec![track(1)],
        ..Default::default()
    };
    import(
        &conn,
        &serde_json::to_value(&library).expect("serialize"),
        crate::models::ImportMode::Overwrite,
    )
    .expect("import");
    let mut invalid_library = library.clone();
    invalid_library.favorites[0].duration_seconds = -1.0;
    assert!(import(
        &conn,
        &serde_json::to_value(invalid_library).expect("serialize"),
        crate::models::ImportMode::Overwrite
    )
    .is_err());
    assert_eq!(
        read::<MusicLibrary>(&conn, "library")
            .expect("retained")
            .favorites
            .len(),
        1
    );
}

#[test]
fn playlist_add_and_import_preserve_unique_song_order() {
    use crate::models::ImportMode;
    let mut conn = Connection::open_in_memory().expect("database");
    conn.execute_batch("CREATE TABLE app_meta(key TEXT PRIMARY KEY,value TEXT NOT NULL)")
        .expect("meta");
    super::super::schema::init(&mut conn).expect("schema");
    let id = uuid::Uuid::new_v4().to_string();
    let mut library = MusicLibrary {
        favorites: vec![track(1), track(1)],
        playlists: vec![MusicPlaylist {
            id: id.clone(),
            name: "Original".into(),
            tracks: vec![track(1), track(1)],
        }],
        ..Default::default()
    };
    let value = serde_json::to_value(&library).expect("serialize");
    assert_eq!(
        import(&conn, &value, ImportMode::Overwrite).expect("overwrite"),
        (2, 0)
    );
    assert_eq!(
        import(&conn, &value, ImportMode::Merge).expect("idempotent merge"),
        (0, 0)
    );
    library.playlists[0].name = "Updated".into();
    library.playlists[0].tracks = vec![track(2), track(1), track(2)];
    let value = serde_json::to_value(&library).expect("serialize");
    assert_eq!(
        import(&conn, &value, ImportMode::Merge).expect("merge"),
        (0, 1)
    );
    let merged: MusicLibrary = read(&conn, "library").expect("read");
    assert_eq!(
        merged.playlists[0]
            .tracks
            .iter()
            .map(|t| t.page)
            .collect::<Vec<_>>(),
        vec![1, 2]
    );
    assert_eq!(merged.playlists[0].name, "Updated");
    assert_eq!(
        import(&conn, &value, ImportMode::Append).expect("append"),
        (1, 0)
    );
    let appended: MusicLibrary = read(&conn, "library").expect("read");
    assert_eq!(appended.favorites.len(), 1);
    assert_eq!(appended.playlists.len(), 2);
    assert_ne!(appended.playlists[1].id, id);
    assert_eq!(appended.playlists[1].tracks.len(), 2);
}

#[test]
fn batch_library_mutations_apply_atomically() {
    let root = std::env::temp_dir().join(format!("mftp-music-batch-{}", uuid::Uuid::new_v4()));
    let storage = Storage::new(root.clone()).expect("storage");
    let repository = MusicRepository(storage.clone());
    let tracks = vec![track(1), track(2), track(3)];

    repository
        .mutate(MusicLibraryAction::FavoriteMany {
            tracks: tracks.clone(),
            favorite: true,
        })
        .expect("favorite many");
    assert_eq!(repository.library().expect("lib").favorites.len(), 3);

    repository
        .mutate(MusicLibraryAction::FavoriteMany {
            tracks: vec![track(1), track(3)],
            favorite: false,
        })
        .expect("unfavorite many");
    assert_eq!(
        repository
            .library()
            .expect("lib")
            .favorites
            .iter()
            .map(|t| t.page)
            .collect::<Vec<_>>(),
        vec![2]
    );

    repository
        .mutate(MusicLibraryAction::CreatePlaylist {
            name: "Batch".into(),
        })
        .expect("create");
    let playlist_id = repository.library().expect("lib").playlists[0].id.clone();
    repository
        .mutate(MusicLibraryAction::AddManyToPlaylist {
            id: playlist_id.clone(),
            tracks: tracks.clone(),
        })
        .expect("add many");
    assert_eq!(
        repository.library().expect("lib").playlists[0].tracks.len(),
        3
    );

    repository
        .mutate(MusicLibraryAction::RemoveManyFromPlaylist {
            id: playlist_id,
            keys: vec![track(1).key(), track(2).key()],
        })
        .expect("remove many");
    assert_eq!(
        repository.library().expect("lib").playlists[0]
            .tracks
            .iter()
            .map(|t| t.page)
            .collect::<Vec<_>>(),
        vec![3]
    );

    for item in tracks {
        repository.played(item).expect("played");
    }
    repository
        .mutate(MusicLibraryAction::RemoveManyHistory {
            keys: vec![track(2).key(), track(3).key()],
        })
        .expect("remove many history");
    assert_eq!(
        repository
            .library()
            .expect("lib")
            .history
            .iter()
            .map(|h| h.track.page)
            .collect::<Vec<_>>(),
        vec![1]
    );

    assert!(repository
        .mutate(MusicLibraryAction::FavoriteMany {
            tracks: vec![],
            favorite: true,
        })
        .is_err());

    drop(repository);
    drop(storage);
    std::fs::remove_dir_all(root).expect("cleanup");
}
