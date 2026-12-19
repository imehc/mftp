use super::{Listener, NativeEvent, QueueCapabilities};
use crate::{
    core::{activity::ActivitySink, diagnostics::Diagnostics, operations::Operations},
    error::{AppError, AppResult},
    modules::music::model::*,
};
use serde::Serialize;
use std::sync::Arc;
use tauri::ipc::{Channel, InvokeResponseBody};

pub(crate) struct Player {
    app: tauri::AppHandle,
    events: Channel,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Load<'a> {
    generation: u32,
    track: MusicTrack,
    stream: MusicStream,
    position: f64,
    volume: f32,
    playing: bool,
    events: &'a Channel,
}

impl Player {
    pub(crate) fn new(
        app: &tauri::AppHandle,
        listener: Listener,
        _: Arc<Operations>,
        _: Arc<Diagnostics>,
        _: Arc<dyn ActivitySink>,
        _: std::path::PathBuf,
    ) -> AppResult<Self> {
        let events = Channel::new(move |body| {
            if let InvokeResponseBody::Json(json) = body {
                if let Ok(event) = serde_json::from_str::<NativeEvent>(&json) {
                    listener(event);
                }
            }
            Ok(())
        });
        Ok(Self {
            app: app.clone(),
            events,
        })
    }

    pub(crate) fn load(
        &mut self,
        generation: u32,
        track: MusicTrack,
        stream: MusicStream,
        position: f64,
        volume: f32,
        playing: bool,
    ) -> AppResult<()> {
        tauri_plugin_native_music::call::<_, serde::de::IgnoredAny>(
            &self.app,
            "load",
            Load {
                generation,
                track,
                stream,
                position,
                volume,
                playing,
                events: &self.events,
            },
        )
        .map_err(|_| bridge())?;
        Ok(())
    }

    pub(crate) fn control(&mut self, action: &MusicAction) -> AppResult<()> {
        tauri_plugin_native_music::call::<_, serde::de::IgnoredAny>(
            &self.app,
            "control",
            serde_json::json!({"action": action}),
        )
        .map_err(|_| bridge())?;
        Ok(())
    }

    pub(crate) fn set_capabilities(&mut self, caps: QueueCapabilities) {
        let _ = tauri_plugin_native_music::call::<_, serde::de::IgnoredAny>(
            &self.app,
            "capabilities",
            caps,
        );
    }

    pub(crate) fn shutdown(&mut self) {
        if let Err(error) =
            tauri_plugin_native_music::call::<_, serde::de::IgnoredAny>(&self.app, "shutdown", ())
        {
            crate::runtime_log!("Native music cleanup failed: {error}");
        }
    }
}

fn bridge() -> AppError {
    AppError::external("music:player", "Native music bridge failed")
}
