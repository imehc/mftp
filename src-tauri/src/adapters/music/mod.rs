use crate::{error::AppError, modules::music::model::*};
use serde::Deserialize;
use std::sync::Arc;

#[cfg(desktop)]
mod desktop;
#[cfg(mobile)]
mod mobile;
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
            event: event.into(),
            position,
            duration,
            action: None,
            error: None,
        }
    }
}

pub(crate) type Listener = Arc<dyn Fn(NativeEvent) + Send + Sync>;
