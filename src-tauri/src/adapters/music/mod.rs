use crate::{error::AppError, modules::music::model::*};
use serde::Deserialize;
use std::sync::Arc;

#[cfg(desktop)]
mod artwork;
#[cfg(desktop)]
mod decoder;
#[cfg(desktop)]
mod desktop;
#[cfg(mobile)]
mod mobile;
#[cfg(desktop)]
mod os_controls;
#[cfg(desktop)]
mod range_reader;

#[cfg(desktop)]
pub(crate) use desktop::Player;
#[cfg(mobile)]
pub(crate) use mobile::Player;

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct NativeEvent {
    #[serde(default)]
    pub generation: u32,
    #[serde(default)]
    pub seek_epoch: u64,
    pub event: String,
    #[serde(default)]
    pub position: f64,
    #[serde(default)]
    pub duration: f64,
    #[serde(default)]
    pub action: Option<MusicAction>,
    #[serde(skip)]
    pub error: Option<AppError>,
}

impl NativeEvent {
    pub(crate) fn state(generation: u32, event: &str, position: f64, duration: f64) -> Self {
        Self {
            generation,
            seek_epoch: 0,
            event: event.into(),
            position,
            duration,
            action: None,
            error: None,
        }
    }

    #[cfg(desktop)]
    pub(crate) fn with_seek_epoch(mut self, seek_epoch: u64) -> Self {
        self.seek_epoch = seek_epoch;
        self
    }
}

pub(crate) type Listener = Arc<dyn Fn(NativeEvent) + Send + Sync>;
