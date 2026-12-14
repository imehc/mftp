use serde::{Deserialize, Serialize};
use specta::Type;

#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, Type, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum MusicSource {
    #[default]
    Bilibili,
}

#[derive(Clone, Debug, Serialize, Deserialize, Type, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MusicTrack {
    #[serde(default)]
    pub source: MusicSource,
    pub video_id: String,
    pub part_id: String,
    pub title: String,
    pub creator: String,
    pub artwork_url: String,
    pub duration_seconds: f64,
    pub page: u32,
}

impl MusicTrack {
    pub fn key(&self) -> String {
        format!("bilibili:{}:{}", self.video_id, self.page)
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MusicPage {
    pub tracks: Vec<MusicTrack>,
    pub page: u32,
    pub has_more: bool,
    #[serde(default)]
    pub remote_error: Option<crate::error::AppError>,
}

#[derive(Clone, Debug, Serialize, Deserialize, Type, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MusicDownload {
    pub track: MusicTrack,
    pub display_name: String,
    #[serde(default)]
    pub custom_creator: Option<String>,
    #[serde(default)]
    pub has_custom_artwork: bool,
    #[serde(default)]
    pub is_custom_renamed: bool,
    pub size_bytes: u64,
    pub downloaded_at: f64,
    pub updated_at: f64,
}

#[derive(Clone, Debug, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MusicDownloadMetadataInput {
    pub key: String,
    pub display_name: Option<String>,
    /// `Some("")` clears custom creator back to the original upstream creator.
    pub creator: Option<String>,
    /// Base64-encoded image bytes (PNG/JPEG/WebP, optional `data:...;base64,` prefix).
    pub artwork_base64: Option<String>,
    /// Verified remote artwork URL returned by `music_artwork_search` (fetched server-side).
    #[serde(default)]
    pub artwork_url: Option<String>,
    #[serde(default)]
    pub clear_artwork: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize, Type, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MusicArtworkCandidate {
    pub id: String,
    pub title: String,
    pub artist: String,
    pub album: Option<String>,
    pub artwork_url: String,
    pub preview_url: String,
}

#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, Type, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum MusicLyricsSource {
    Lrclib,
    Manual,
    #[default]
    None,
}

#[derive(Clone, Debug, Serialize, Deserialize, Type, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MusicLyrics {
    pub track_key: String,
    pub synced_lyrics: Option<String>,
    pub plain_lyrics: Option<String>,
    pub source: MusicLyricsSource,
    pub matched_title: Option<String>,
    pub matched_artist: Option<String>,
    pub offset_ms: i32,
    pub updated_at: f64,
}

#[derive(Clone, Debug, Serialize, Deserialize, Type, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MusicLyricsCandidate {
    pub id: String,
    pub title: String,
    pub artist: String,
    pub album: Option<String>,
    pub duration_seconds: Option<f64>,
    pub synced_lyrics: Option<String>,
    pub plain_lyrics: Option<String>,
    pub source: MusicLyricsSource,
}

#[derive(Clone, Debug, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MusicLyricsSaveInput {
    pub key: String,
    pub synced_lyrics: Option<String>,
    pub plain_lyrics: Option<String>,
    pub source: MusicLyricsSource,
    pub matched_title: Option<String>,
    pub matched_artist: Option<String>,
    pub offset_ms: Option<i32>,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MusicDownloadsSnapshot {
    pub downloads: Vec<MusicDownload>,
    pub cached_keys: Vec<String>,
    pub cache_count: u32,
    pub cache_bytes: u64,
    pub downloads_bytes: u64,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, Type, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum MusicDownloadStatus {
    Queued,
    Downloading,
    Completed,
    Failed,
    Cancelled,
}

#[derive(Clone, Debug, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MusicDownloadEvent {
    pub key: String,
    pub track: MusicTrack,
    pub status: MusicDownloadStatus,
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
    pub error: Option<crate::error::AppError>,
}

#[derive(Clone, Debug, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MusicDownloadResult {
    pub status: MusicDownloadStatus,
    pub from_cache: bool,
    pub download: Option<MusicDownload>,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MusicLibrary {
    pub favorites: Vec<MusicTrack>,
    pub playlists: Vec<MusicPlaylist>,
    pub history: Vec<MusicHistory>,
}

#[derive(Clone, Debug, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MusicPlaylist {
    pub id: String,
    pub name: String,
    pub tracks: Vec<MusicTrack>,
}

#[derive(Clone, Debug, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MusicHistory {
    pub track: MusicTrack,
    pub played_at: f64,
    pub play_count: u32,
}

#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, Type, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum MusicMode {
    #[default]
    Sequential,
    Loop,
    RepeatOne,
    Shuffle,
}

#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, Type, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum MusicStatus {
    #[default]
    Idle,
    Loading,
    Playing,
    Paused,
    Ended,
    Error,
}

#[derive(Clone, Debug, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MusicQueueEntry {
    pub id: String,
    pub track: MusicTrack,
}

#[derive(Clone, Debug, Serialize, Deserialize, Type, PartialEq)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum MusicSleepTimer {
    AfterTrack,
    Until { ends_at_ms: f64 },
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, Type, PartialEq, Eq)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum MusicSleepTimerOption {
    Off,
    Minutes { minutes: u32 },
    AfterTrack,
}

#[derive(Clone, Debug, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MusicSnapshot {
    pub revision: u32,
    pub queue: Vec<MusicQueueEntry>,
    pub current_id: Option<String>,
    pub status: MusicStatus,
    pub position: f64,
    pub duration: f64,
    pub mode: MusicMode,
    #[serde(default = "default_volume")]
    pub volume: f32,
    #[serde(default)]
    pub sleep_timer: Option<MusicSleepTimer>,
    pub error: Option<crate::error::AppError>,
}

#[derive(Clone, Debug, Serialize, Deserialize, Type)]
#[serde(tag = "type", content = "value", rename_all = "camelCase")]
pub enum MusicAction {
    Play,
    Pause,
    Stop,
    Next,
    Previous,
    Seek(f64),
    Volume(f32),
    Mode(MusicMode),
    SleepTimer(MusicSleepTimerOption),
    Jump(String),
    Remove(String),
    RemoveMany(Vec<String>),
    Reorder(Vec<String>),
    Clear,
}

#[derive(Clone, Debug, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum MusicEnqueueMode {
    Play,
    Next,
    Append,
    Replace,
}

#[derive(Clone, Debug, Serialize, Deserialize, Type)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum MusicLibraryAction {
    Favorite {
        track: MusicTrack,
        favorite: bool,
    },
    FavoriteMany {
        tracks: Vec<MusicTrack>,
        favorite: bool,
    },
    CreatePlaylist {
        name: String,
    },
    RenamePlaylist {
        id: String,
        name: String,
    },
    DeletePlaylist {
        id: String,
    },
    AddToPlaylist {
        id: String,
        track: MusicTrack,
    },
    AddManyToPlaylist {
        id: String,
        tracks: Vec<MusicTrack>,
    },
    RemoveFromPlaylist {
        id: String,
        key: String,
    },
    RemoveManyFromPlaylist {
        id: String,
        keys: Vec<String>,
    },
    ReorderPlaylist {
        id: String,
        keys: Vec<String>,
    },
    RemoveHistory {
        key: String,
    },
    RemoveManyHistory {
        keys: Vec<String>,
    },
    ClearHistory,
}

#[derive(Clone, Debug, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MusicProgress {
    pub revision: u32,
    pub current_id: Option<String>,
    pub status: MusicStatus,
    pub position: f64,
    pub duration: f64,
    pub error: Option<crate::error::AppError>,
}

// Stream URLs and native resources never cross the public IPC boundary.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct MusicStream {
    pub url: String,
    pub backups: Vec<String>,
    pub initialization: Option<String>,
    pub index_range: Option<String>,
    pub local_path: Option<String>,
}

fn default_volume() -> f32 {
    1.0
}

impl Default for MusicSnapshot {
    fn default() -> Self {
        Self {
            revision: 0,
            queue: vec![],
            current_id: None,
            status: MusicStatus::Idle,
            position: 0.0,
            duration: 0.0,
            mode: MusicMode::Sequential,
            volume: 1.0,
            sleep_timer: None,
            error: None,
        }
    }
}
