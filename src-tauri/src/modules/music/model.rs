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
    Jump(String),
    Remove(String),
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
    Favorite { track: MusicTrack, favorite: bool },
    CreatePlaylist { name: String },
    RenamePlaylist { id: String, name: String },
    DeletePlaylist { id: String },
    AddToPlaylist { id: String, track: MusicTrack },
    RemoveFromPlaylist { id: String, key: String },
    ReorderPlaylist { id: String, keys: Vec<String> },
    RemoveHistory { key: String },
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
            error: None,
        }
    }
}
