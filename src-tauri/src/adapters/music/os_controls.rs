use super::{artwork::format_souvlaki_cover_url, Listener, NativeEvent};
use crate::modules::music::model::{MusicAction, MusicTrack};
use std::{path::Path, time::Duration};

/// Attaches desktop OS media controls (macOS Now Playing / Windows SMTC / Linux MPRIS).
pub(super) fn attach_controls(
    listener: Listener,
    hwnd: Option<usize>,
) -> Option<souvlaki::MediaControls> {
    use souvlaki::{MediaControlEvent as E, PlatformConfig};
    let mut controls = souvlaki::MediaControls::new(PlatformConfig {
        display_name: "MFTP",
        dbus_name: "mftp.music",
        hwnd: hwnd.map(|v| v as *mut std::ffi::c_void),
    })
    .ok()?;
    controls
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
                _ => return,
            };
            let mut event = NativeEvent::state(0, "action", 0.0, 0.0);
            event.action = Some(action);
            listener(event);
        })
        .ok()?;
    Some(controls)
}

pub(super) fn set_metadata(
    controls: &mut Option<souvlaki::MediaControls>,
    track: &MusicTrack,
    duration: f64,
    playing: bool,
    position: f64,
    cover_path: Option<&Path>,
) {
    let Some(c) = controls else {
        return;
    };
    let cover_url = cover_path.and_then(format_souvlaki_cover_url);
    let dur = (duration.is_finite() && duration > 0.0).then(|| Duration::from_secs_f64(duration));
    let _ = c.set_metadata(souvlaki::MediaMetadata {
        title: Some(&track.title),
        artist: Some(&track.creator),
        cover_url: cover_url.as_deref(),
        duration: dur,
        ..Default::default()
    });
    set_playback(controls, playing, position);
}

pub(super) fn set_playback(
    controls: &mut Option<souvlaki::MediaControls>,
    playing: bool,
    position: f64,
) {
    let Some(c) = controls else {
        return;
    };
    let progress = Some(souvlaki::MediaPosition(Duration::from_secs_f64(
        position.max(0.0),
    )));
    let _ = c.set_playback(if playing {
        souvlaki::MediaPlayback::Playing { progress }
    } else {
        souvlaki::MediaPlayback::Paused { progress }
    });
}
