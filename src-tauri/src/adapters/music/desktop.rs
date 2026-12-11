use super::{range_reader::RangeReader, Listener, NativeEvent};
use crate::{
    core::{
        activity::ActivitySink,
        diagnostics::Diagnostics,
        operations::{OperationLease, Operations},
    },
    error::{AppError, AppResult},
    modules::music::model::*,
};
use parking_lot::Mutex;
use rodio::{Decoder, OutputStream, OutputStreamBuilder, Sink, Source};
use std::{
    fs::File,
    io::{self, BufReader, Read, Seek, SeekFrom},
    sync::{
        atomic::{AtomicU32, AtomicU64, Ordering},
        mpsc::{self, Receiver, SyncSender},
        Arc,
    },
    thread::JoinHandle,
    time::{Duration, Instant},
};

enum AudioSource {
    Remote(RangeReader),
    Local {
        reader: BufReader<File>,
        length: u64,
    },
}

impl AudioSource {
    fn length(&self) -> u64 {
        match self {
            Self::Remote(reader) => reader.length(),
            Self::Local { length, .. } => *length,
        }
    }
}

impl Read for AudioSource {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        match self {
            Self::Remote(reader) => reader.read(buf),
            Self::Local { reader, .. } => reader.read(buf),
        }
    }
}

impl Seek for AudioSource {
    fn seek(&mut self, pos: SeekFrom) -> io::Result<u64> {
        match self {
            Self::Remote(reader) => reader.seek(pos),
            Self::Local { reader, .. } => reader.seek(pos),
        }
    }
}

enum Command {
    Load(u32, Box<MusicTrack>, MusicStream, f64, f32, bool),
    Seek(f64),
    Stop,
    Quit,
}

pub(crate) struct Player {
    tx: SyncSender<Command>,
    generation: Arc<AtomicU32>,
    sink: Arc<Mutex<Option<Arc<Sink>>>>,
    worker: Option<JoinHandle<()>>,
}

impl Player {
    pub(crate) fn new(
        app: &tauri::AppHandle,
        listener: Listener,
        operations: Arc<Operations>,
        diagnostics: Arc<Diagnostics>,
        activity: Arc<dyn ActivitySink>,
    ) -> AppResult<Self> {
        let (tx, rx) = mpsc::sync_channel(32);
        let generation = Arc::new(AtomicU32::new(0));
        let sink = Arc::new(Mutex::new(None));
        let (current, output) = (generation.clone(), sink.clone());
        #[cfg(windows)]
        let hwnd = {
            use tauri::Manager;
            app.get_webview_window("main")
                .and_then(|w| w.hwnd().ok())
                .map(|h| h.0 as usize)
        };
        #[cfg(not(windows))]
        let hwnd: Option<usize> = {
            let _ = app;
            None
        };
        let worker = std::thread::Builder::new()
            .name("music-decoder".into())
            .spawn(move || {
                run(
                    rx,
                    current,
                    output,
                    listener,
                    operations,
                    diagnostics,
                    activity,
                    hwnd,
                );
            })?;
        Ok(Self {
            tx,
            generation,
            sink,
            worker: Some(worker),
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
        self.generation.store(generation, Ordering::Release);
        if let Some(sink) = self.sink.lock().as_ref() {
            sink.stop();
        }
        self.send(Command::Load(
            generation,
            Box::new(track),
            stream,
            position,
            volume,
            playing,
        ))
    }

    pub(crate) fn control(&mut self, action: &MusicAction) -> AppResult<()> {
        match action {
            MusicAction::Seek(position) => self.send(Command::Seek(*position))?,
            MusicAction::Stop | MusicAction::Clear => {
                self.generation.fetch_add(1, Ordering::AcqRel);
                if let Some(sink) = self.sink.lock().as_ref() {
                    sink.stop();
                }
                self.send(Command::Stop)?;
            }
            _ => {
                if let Some(sink) = self.sink.lock().as_ref() {
                    match action {
                        MusicAction::Play => sink.play(),
                        MusicAction::Pause => sink.pause(),
                        MusicAction::Volume(v) => sink.set_volume(*v),
                        _ => {}
                    }
                }
            }
        }
        Ok(())
    }

    fn send(&self, command: Command) -> AppResult<()> {
        self.tx
            .try_send(command)
            .map_err(|_| AppError::external("music:player", "Audio worker unavailable or busy"))
    }

    pub(crate) fn shutdown(&mut self) {
        self.generation.fetch_add(1, Ordering::AcqRel);
        if let Some(sink) = self.sink.lock().as_ref() {
            sink.stop();
        }
        let _ = self.tx.send(Command::Quit);
        if let Some(worker) = self.worker.take() {
            if worker.join().is_err() {
                crate::runtime_log!("Music decoder worker failed");
            }
        }
    }
}

impl Drop for Player {
    fn drop(&mut self) {
        self.shutdown();
    }
}

struct Active {
    generation: u32,
    track: MusicTrack,
    decoder: Decoder<AudioSource>,
    sink: Arc<Sink>,
    _output: OutputStream,
    _lease: OperationLease,
    consumed: Arc<AtomicU64>,
    base: f64,
    exhausted: bool,
    channels: u16,
    rate: u32,
}

impl Active {
    fn position(&self) -> f64 {
        self.base
            + self.consumed.load(Ordering::Relaxed) as f64
                / f64::from(self.channels)
                / f64::from(self.rate)
    }
}

// Audio callbacks only pull PCM already decoded on this worker. The bound is
// eight quarter-second chunks, plus one 256 KiB compressed HTTP range.
struct PcmChunk {
    samples: std::vec::IntoIter<f32>,
    channels: u16,
    rate: u32,
    consumed: Arc<AtomicU64>,
}

impl Iterator for PcmChunk {
    type Item = f32;
    fn next(&mut self) -> Option<f32> {
        let value = self.samples.next()?;
        self.consumed.fetch_add(1, Ordering::Relaxed);
        Some(value)
    }
    fn size_hint(&self) -> (usize, Option<usize>) {
        self.samples.size_hint()
    }
}

impl Source for PcmChunk {
    fn current_span_len(&self) -> Option<usize> {
        Some(self.samples.len())
    }
    fn channels(&self) -> u16 {
        self.channels
    }
    fn sample_rate(&self) -> u32 {
        self.rate
    }
    fn total_duration(&self) -> Option<Duration> {
        None
    }
}

#[allow(clippy::too_many_arguments)]
fn run(
    rx: Receiver<Command>,
    current: Arc<AtomicU32>,
    output: Arc<Mutex<Option<Arc<Sink>>>>,
    listener: Listener,
    operations: Arc<Operations>,
    diagnostics: Arc<Diagnostics>,
    activity: Arc<dyn ActivitySink>,
    hwnd: Option<usize>,
) {
    let mut controls = system_controls(listener.clone(), hwnd);
    let mut active: Option<Active> = None;
    let mut notified = Instant::now();
    loop {
        let command = if active.is_some() {
            rx.recv_timeout(Duration::from_millis(20)).ok()
        } else {
            rx.recv().ok()
        };
        match command {
            Some(Command::Quit) => break,
            Some(Command::Stop) => {
                active = None;
                *output.lock() = None;
                if let Some(c) = &mut controls {
                    let _ = c.set_playback(souvlaki::MediaPlayback::Stopped);
                }
            }
            Some(Command::Load(generation, track, stream, position, volume, playing)) => {
                active = None;
                let result = (|| -> AppResult<Active> {
                    let lease = operations.begin()?;
                    let reader = if let Some(path) = stream.local_path.as_deref() {
                        let file = File::open(path)?;
                        let length = file.metadata()?.len();
                        if length == 0 {
                            return Err(AppError::external(
                                "music:player",
                                "Local audio file is empty",
                            ));
                        }
                        AudioSource::Local {
                            reader: BufReader::new(file),
                            length,
                        }
                    } else {
                        let urls = std::iter::once(stream.url).chain(stream.backups).collect();
                        AudioSource::Remote(RangeReader::new(
                            urls,
                            generation,
                            current.clone(),
                            diagnostics.clone(),
                            activity.clone(),
                        )?)
                    };
                    let length = reader.length();
                    let mut decoder = Decoder::builder()
                        .with_data(reader)
                        .with_byte_len(length)
                        .with_seekable(true)
                        .with_hint("m4a")
                        .build()
                        .map_err(player_error)?;
                    if position > 0.0 {
                        decoder
                            .try_seek(Duration::from_secs_f64(position))
                            .map_err(player_error)?;
                    }
                    let (channels, rate) = (decoder.channels(), decoder.sample_rate());
                    if channels == 0 || rate == 0 {
                        return Err(AppError::external("music:player", "Invalid audio format"));
                    }
                    let mut stream =
                        OutputStreamBuilder::open_default_stream().map_err(player_error)?;
                    stream.log_on_drop(false);
                    let sink = Arc::new(Sink::connect_new(stream.mixer()));
                    sink.set_volume(volume);
                    if !playing {
                        sink.pause();
                    }
                    *output.lock() = Some(sink.clone());
                    Ok(Active {
                        generation,
                        track: *track,
                        decoder,
                        sink,
                        _output: stream,
                        _lease: lease,
                        consumed: Arc::new(AtomicU64::new(0)),
                        base: position,
                        exhausted: false,
                        channels,
                        rate,
                    })
                })();
                match result {
                    Ok(value) => {
                        if let Some(c) = &mut controls {
                            let _ = c.set_metadata(souvlaki::MediaMetadata {
                                title: Some(&value.track.title),
                                artist: Some(&value.track.creator),
                                cover_url: None,
                                duration: Some(Duration::from_secs_f64(
                                    value.track.duration_seconds,
                                )),
                                ..Default::default()
                            });
                        }
                        listener(NativeEvent::state(
                            generation,
                            if playing { "playing" } else { "paused" },
                            position,
                            value.track.duration_seconds,
                        ));
                        active = Some(value);
                    }
                    Err(error) => {
                        let mut event = NativeEvent::state(generation, "error", position, 0.0);
                        event.error = Some(error);
                        listener(event);
                    }
                }
            }
            Some(Command::Seek(position)) => {
                if let Some(value) = &mut active {
                    let paused = value.sink.is_paused();
                    value.sink.clear();
                    if !paused {
                        value.sink.play();
                    }
                    match value.decoder.try_seek(Duration::from_secs_f64(position)) {
                        Ok(()) => {
                            value.base = position;
                            value.consumed = Arc::new(AtomicU64::new(0));
                            value.exhausted = false;
                        }
                        Err(error) => {
                            let mut event = NativeEvent::state(
                                value.generation,
                                "error",
                                value.position(),
                                0.0,
                            );
                            event.error = Some(player_error(error));
                            listener(event);
                        }
                    }
                }
            }
            None => {
                if active.is_none() {
                    break;
                }
            }
        }
        let Some(value) = &mut active else {
            continue;
        };
        if current.load(Ordering::Acquire) != value.generation {
            active = None;
            continue;
        }
        while !value.exhausted && value.sink.len() < 8 {
            let samples: Vec<f32> = value
                .decoder
                .by_ref()
                .take(usize::from(value.channels) * value.rate as usize / 4)
                .collect();
            if samples.is_empty() {
                value.exhausted = true;
                break;
            }
            value.sink.append(PcmChunk {
                samples: samples.into_iter(),
                channels: value.channels,
                rate: value.rate,
                consumed: value.consumed.clone(),
            });
        }
        if notified.elapsed() >= Duration::from_millis(500) {
            let playing = !value.sink.is_paused();
            let position = value.position();
            listener(NativeEvent::state(
                value.generation,
                if playing { "playing" } else { "paused" },
                position,
                value.track.duration_seconds,
            ));
            if let Some(c) = &mut controls {
                let progress = Some(souvlaki::MediaPosition(Duration::from_secs_f64(
                    position.max(0.0),
                )));
                let _ = c.set_playback(if playing {
                    souvlaki::MediaPlayback::Playing { progress }
                } else {
                    souvlaki::MediaPlayback::Paused { progress }
                });
            }
            notified = Instant::now();
        }
        if value.exhausted && value.sink.empty() {
            let position = value.position();
            let short = position + 3.0 < value.track.duration_seconds;
            let mut event = NativeEvent::state(
                value.generation,
                if short { "error" } else { "ended" },
                position,
                value.track.duration_seconds,
            );
            if short {
                event.error = Some(AppError::external(
                    "music:stream",
                    "Audio stream ended before expected duration",
                ));
            }
            listener(event);
            active = None;
        }
    }
    *output.lock() = None;
}

fn player_error(error: impl std::fmt::Display) -> AppError {
    AppError::external("music:player", error.to_string())
}

fn system_controls(listener: Listener, hwnd: Option<usize>) -> Option<souvlaki::MediaControls> {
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
