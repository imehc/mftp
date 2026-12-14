use super::{Listener, NativeEvent, QueueCapabilities};
use crate::modules::music::model::MusicTrack;
use std::path::Path;
use tauri::Manager;

/// Brings the main application window to the foreground (unminimizing if needed).
#[cfg_attr(target_os = "macos", allow(dead_code))]
pub(super) fn raise_main_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
    #[cfg(target_os = "macos")]
    unsafe {
        macos_native::mftp_music_activate_app();
    }
}

#[cfg(target_os = "macos")]
mod macos_native {
    use super::*;
    use crate::modules::music::model::MusicAction;
    use parking_lot::Mutex;
    use std::ffi::{c_char, CString};

    const CMD_PLAY: i32 = 1;
    const CMD_PAUSE: i32 = 2;
    const CMD_TOGGLE: i32 = 3;
    const CMD_NEXT: i32 = 4;
    const CMD_PREVIOUS: i32 = 5;
    const CMD_STOP: i32 = 6;
    const CMD_SEEK: i32 = 7;

    static LISTENER: Mutex<Option<Listener>> = Mutex::new(None);

    extern "C" {
        fn mftp_music_now_playing_attach(callback: extern "C" fn(i32, f64));
        fn mftp_music_now_playing_detach();
        fn mftp_music_now_playing_set_metadata(
            title_utf8: *const c_char,
            artist_utf8: *const c_char,
            duration: f64,
            playing: bool,
            position: f64,
            cover_path_utf8: *const c_char,
        );
        fn mftp_music_now_playing_set_playback(playing: bool, position: f64);
        fn mftp_music_now_playing_set_stopped();
        fn mftp_music_now_playing_set_capabilities(
            can_previous: bool,
            can_next: bool,
            queue_index: u32,
            queue_count: u32,
        );
        pub(super) fn mftp_music_activate_app();
    }

    extern "C" fn on_command(kind: i32, value: f64) {
        let Some(listener) = LISTENER.lock().clone() else {
            return;
        };
        if kind == CMD_TOGGLE {
            listener(NativeEvent::state(0, "toggle", 0.0, 0.0));
            return;
        }
        let action = match kind {
            CMD_PLAY => MusicAction::Play,
            CMD_PAUSE => MusicAction::Pause,
            CMD_NEXT => MusicAction::Next,
            CMD_PREVIOUS => MusicAction::Previous,
            CMD_STOP => MusicAction::Stop,
            CMD_SEEK if value.is_finite() => MusicAction::Seek(value.max(0.0)),
            _ => return,
        };
        let mut event = NativeEvent::state(0, "action", 0.0, 0.0);
        event.action = Some(action);
        listener(event);
    }

    pub(in crate::adapters::music) struct OsControls;

    impl OsControls {
        pub(in crate::adapters::music) fn attach(
            listener: Listener,
            _app: tauri::AppHandle,
            _hwnd: Option<usize>,
        ) -> Option<Self> {
            *LISTENER.lock() = Some(listener);
            unsafe {
                mftp_music_now_playing_attach(on_command);
            }
            Some(Self)
        }

        pub(in crate::adapters::music) fn set_metadata(
            &mut self,
            track: &MusicTrack,
            duration: f64,
            playing: bool,
            position: f64,
            cover_path: Option<&Path>,
        ) {
            let title = CString::new(track.title.replace('\0', "")).ok();
            let artist = CString::new(track.creator.replace('\0', "")).ok();
            let cover = cover_path
                .and_then(|p| p.to_str())
                .and_then(|s| CString::new(s.replace('\0', "")).ok());
            unsafe {
                mftp_music_now_playing_set_metadata(
                    title.as_ref().map_or(std::ptr::null(), |s| s.as_ptr()),
                    artist.as_ref().map_or(std::ptr::null(), |s| s.as_ptr()),
                    duration,
                    playing,
                    position,
                    cover.as_ref().map_or(std::ptr::null(), |s| s.as_ptr()),
                );
            }
        }

        pub(in crate::adapters::music) fn set_playback(&mut self, playing: bool, position: f64) {
            unsafe {
                mftp_music_now_playing_set_playback(playing, position);
            }
        }

        pub(in crate::adapters::music) fn set_stopped(&mut self) {
            unsafe {
                mftp_music_now_playing_set_stopped();
            }
        }

        pub(in crate::adapters::music) fn set_capabilities(&mut self, caps: QueueCapabilities) {
            unsafe {
                mftp_music_now_playing_set_capabilities(
                    caps.can_previous,
                    caps.can_next,
                    caps.queue_index,
                    caps.queue_count,
                );
            }
        }
    }

    impl Drop for OsControls {
        fn drop(&mut self) {
            *LISTENER.lock() = None;
            unsafe {
                mftp_music_now_playing_detach();
            }
        }
    }
}

#[cfg(not(target_os = "macos"))]
mod souvlaki_native {
    use super::*;
    use crate::adapters::music::artwork::format_souvlaki_cover_url;
    use crate::modules::music::model::MusicAction;
    use std::time::Duration;

    pub(in crate::adapters::music) struct OsControls {
        inner: souvlaki::MediaControls,
    }

    impl OsControls {
        pub(in crate::adapters::music) fn attach(
            listener: Listener,
            app: tauri::AppHandle,
            hwnd: Option<usize>,
        ) -> Option<Self> {
            use souvlaki::{MediaControlEvent as E, PlatformConfig};
            let mut inner = souvlaki::MediaControls::new(PlatformConfig {
                display_name: "MFTP",
                dbus_name: "mftp.music",
                hwnd: hwnd.map(|v| v as *mut std::ffi::c_void),
            })
            .ok()?;
            inner
                .attach(move |event| {
                    let action = match event {
                        E::Play => MusicAction::Play,
                        E::Pause => MusicAction::Pause,
                        E::Toggle => {
                            listener(NativeEvent::state(0, "toggle", 0.0, 0.0));
                            return;
                        }
                        E::Next => MusicAction::Next,
                        E::Previous => MusicAction::Previous,
                        E::Stop => MusicAction::Stop,
                        E::SetPosition(position) => MusicAction::Seek(position.0.as_secs_f64()),
                        E::SetVolume(volume) => MusicAction::Volume(volume.clamp(0.0, 1.0) as f32),
                        E::Raise => {
                            raise_main_window(&app);
                            return;
                        }
                        _ => return,
                    };
                    let mut event = NativeEvent::state(0, "action", 0.0, 0.0);
                    event.action = Some(action);
                    listener(event);
                })
                .ok()?;
            Some(Self { inner })
        }

        pub(in crate::adapters::music) fn set_metadata(
            &mut self,
            track: &MusicTrack,
            duration: f64,
            playing: bool,
            position: f64,
            cover_path: Option<&Path>,
        ) {
            let cover_url = cover_path.and_then(format_souvlaki_cover_url);
            let dur =
                (duration.is_finite() && duration > 0.0).then(|| Duration::from_secs_f64(duration));
            let _ = self.inner.set_metadata(souvlaki::MediaMetadata {
                title: Some(&track.title),
                artist: Some(&track.creator),
                cover_url: cover_url.as_deref(),
                duration: dur,
                ..Default::default()
            });
            self.set_playback(playing, position);
        }

        pub(in crate::adapters::music) fn set_playback(&mut self, playing: bool, position: f64) {
            let progress = Some(souvlaki::MediaPosition(Duration::from_secs_f64(
                position.max(0.0),
            )));
            let _ = self.inner.set_playback(if playing {
                souvlaki::MediaPlayback::Playing { progress }
            } else {
                souvlaki::MediaPlayback::Paused { progress }
            });
        }

        pub(in crate::adapters::music) fn set_stopped(&mut self) {
            let _ = self.inner.set_playback(souvlaki::MediaPlayback::Stopped);
        }

        pub(in crate::adapters::music) fn set_capabilities(&mut self, _caps: QueueCapabilities) {}
    }
}

#[cfg(target_os = "macos")]
pub(super) use macos_native::OsControls;
#[cfg(not(target_os = "macos"))]
pub(super) use souvlaki_native::OsControls;
