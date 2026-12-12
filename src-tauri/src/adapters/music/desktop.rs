use super::{
    artwork::{cached_cover, fetch_and_cache_cover},
    decoder::{AudioDecoder, SeekOutcome},
    os_controls,
    range_reader::RangeReader,
    Listener, NativeEvent,
};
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
use rodio::{OutputStream, OutputStreamBuilder, Sink, Source};
use std::{
    fs::File,
    io::{self, BufReader, Read, Seek, SeekFrom},
    path::PathBuf,
    sync::{
        atomic::{AtomicU32, AtomicU64, Ordering},
        mpsc::{self, Receiver, SyncSender},
        Arc,
    },
    thread::JoinHandle,
    time::{Duration, Instant},
};
use symphonia::core::io::MediaSource;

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

impl MediaSource for AudioSource {
    fn is_seekable(&self) -> bool {
        true
    }

    fn byte_len(&self) -> Option<u64> {
        Some(self.length())
    }
}

enum Command {
    Load(u32, Box<MusicTrack>, MusicStream, f64, f32, bool),
    Seek(u64, f64),
    ArtworkReady(u32, PathBuf),
    Stop,
    Quit,
}

pub(crate) struct Player {
    tx: SyncSender<Command>,
    generation: Arc<AtomicU32>,
    seek_epoch: Arc<AtomicU64>,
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
        covers_dir: PathBuf,
    ) -> AppResult<Self> {
        let (tx, rx) = mpsc::sync_channel(32);
        let worker_tx = tx.clone();
        let generation = Arc::new(AtomicU32::new(0));
        let seek_epoch = Arc::new(AtomicU64::new(0));
        let sink = Arc::new(Mutex::new(None));
        let (current, current_seek, output) =
            (generation.clone(), seek_epoch.clone(), sink.clone());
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
                    worker_tx,
                    current,
                    current_seek,
                    output,
                    listener,
                    operations,
                    diagnostics,
                    activity,
                    covers_dir,
                    hwnd,
                );
            })?;
        Ok(Self {
            tx,
            generation,
            seek_epoch,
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
        self.seek_epoch.store(0, Ordering::Release);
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
            MusicAction::Seek(position) => {
                // Increment seek_epoch before enqueuing so in-flight ticks from
                // the previous position are ignored until seek completes.
                let epoch = self.seek_epoch.fetch_add(1, Ordering::AcqRel) + 1;
                self.send(Command::Seek(epoch, *position))?;
            }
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
    seek_epoch: u64,
    track: MusicTrack,
    duration: f64,
    decoder: AudioDecoder,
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
    tx: SyncSender<Command>,
    current: Arc<AtomicU32>,
    current_seek: Arc<AtomicU64>,
    output: Arc<Mutex<Option<Arc<Sink>>>>,
    listener: Listener,
    operations: Arc<Operations>,
    diagnostics: Arc<Diagnostics>,
    activity: Arc<dyn ActivitySink>,
    covers_dir: PathBuf,
    hwnd: Option<usize>,
) {
    let mut controls = os_controls::attach_controls(listener.clone(), hwnd);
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
            Some(Command::ArtworkReady(generation, path)) => {
                if let Some(value) = &active {
                    if value.generation == generation
                        && current.load(Ordering::Acquire) == generation
                    {
                        os_controls::set_metadata(
                            &mut controls,
                            &value.track,
                            value.duration,
                            !value.sink.is_paused(),
                            value.position(),
                            Some(&path),
                        );
                    }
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
                    let mut decoder = AudioDecoder::open(reader)?;
                    let duration = decoder
                        .total_duration()
                        .unwrap_or(track.duration_seconds);
                    let start_pos = if duration > 0.0 {
                        position.clamp(0.0, duration)
                    } else {
                        position.max(0.0)
                    };
                    let mut exhausted = false;
                    let base = if start_pos > 0.0 {
                        match decoder.seek(start_pos)? {
                            SeekOutcome::Position(landed) => landed,
                            SeekOutcome::EndOfStream => {
                                exhausted = true;
                                duration.max(start_pos)
                            }
                        }
                    } else {
                        0.0
                    };
                    let (channels, rate) = (decoder.channels(), decoder.sample_rate());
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
                        seek_epoch: 0,
                        track: *track,
                        duration,
                        decoder,
                        sink,
                        _output: stream,
                        _lease: lease,
                        consumed: Arc::new(AtomicU64::new(0)),
                        base,
                        exhausted,
                        channels,
                        rate,
                    })
                })();
                match result {
                    Ok(value) => {
                        let cached = cached_cover(&covers_dir, &value.track.artwork_url);
                        os_controls::set_metadata(
                            &mut controls,
                            &value.track,
                            value.duration,
                            playing,
                            value.base,
                            cached.as_deref(),
                        );
                        if cached.is_none() && !value.track.artwork_url.is_empty() {
                            let url = value.track.artwork_url.clone();
                            let dir = covers_dir.clone();
                            let reply_tx = tx.clone();
                            let current_gen = current.clone();
                            let _ = std::thread::Builder::new()
                                .name("music-cover".into())
                                .spawn(move || {
                                    if current_gen.load(Ordering::Acquire) != generation {
                                        return;
                                    }
                                    if let Some(path) = fetch_and_cache_cover(&dir, &url) {
                                        if current_gen.load(Ordering::Acquire) == generation {
                                            let _ = reply_tx
                                                .try_send(Command::ArtworkReady(generation, path));
                                        }
                                    }
                                });
                        }
                        listener(
                            NativeEvent::state(
                                generation,
                                if playing { "playing" } else { "paused" },
                                value.base,
                                value.duration,
                            )
                            .with_seek_epoch(value.seek_epoch),
                        );
                        notified = Instant::now();
                        active = Some(value);
                    }
                    Err(error) => {
                        let mut event = NativeEvent::state(generation, "error", position, 0.0);
                        event.error = Some(error);
                        listener(event);
                    }
                }
            }
            Some(Command::Seek(epoch, position)) => {
                if let Some(value) = &mut active {
                    // Coalesce rapid seeks by skipping superseded epochs in the queue.
                    if epoch < current_seek.load(Ordering::Acquire) {
                        continue;
                    }
                    let target = if value.duration > 0.0 {
                        position.clamp(0.0, value.duration)
                    } else {
                        position.max(0.0)
                    };
                    let paused = value.sink.is_paused();
                    value.sink.clear();
                    if !paused {
                        value.sink.play();
                    }
                    match value.decoder.seek(target) {
                        Ok(SeekOutcome::Position(landed)) => {
                            value.base = landed;
                            value.consumed = Arc::new(AtomicU64::new(0));
                            value.exhausted = false;
                            value.seek_epoch = epoch;
                            let playing = !value.sink.is_paused();
                            listener(
                                NativeEvent::state(
                                    value.generation,
                                    if playing { "playing" } else { "paused" },
                                    landed,
                                    value.duration,
                                )
                                .with_seek_epoch(epoch),
                            );
                            os_controls::set_playback(&mut controls, playing, landed);
                            notified = Instant::now();
                        }
                        Ok(SeekOutcome::EndOfStream) => {
                            value.base = value.duration.max(target);
                            value.consumed = Arc::new(AtomicU64::new(0));
                            value.exhausted = true;
                            value.seek_epoch = epoch;
                            notified = Instant::now();
                        }
                        Err(error) => {
                            let mut event = NativeEvent::state(
                                value.generation,
                                "error",
                                value.position(),
                                value.duration,
                            )
                            .with_seek_epoch(epoch);
                            event.error = Some(error);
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
        let chunk_samples = usize::from(value.channels) * value.rate as usize / 4;
        while !value.exhausted && value.sink.len() < 8 {
            match value.decoder.read_samples(chunk_samples) {
                Ok(samples) if samples.is_empty() => {
                    value.exhausted = true;
                    break;
                }
                Ok(samples) => {
                    value.sink.append(PcmChunk {
                        samples: samples.into_iter(),
                        channels: value.channels,
                        rate: value.rate,
                        consumed: value.consumed.clone(),
                    });
                }
                Err(error) => {
                    let mut event = NativeEvent::state(
                        value.generation,
                        "error",
                        value.position(),
                        value.duration,
                    )
                    .with_seek_epoch(value.seek_epoch);
                    event.error = Some(error);
                    listener(event);
                    active = None;
                    break;
                }
            }
        }
        let Some(value) = &mut active else {
            continue;
        };
        if notified.elapsed() >= Duration::from_millis(250) {
            if current_seek.load(Ordering::Acquire) == value.seek_epoch {
                let playing = !value.sink.is_paused();
                let position = value.position();
                listener(
                    NativeEvent::state(
                        value.generation,
                        if playing { "playing" } else { "paused" },
                        position,
                        value.duration,
                    )
                    .with_seek_epoch(value.seek_epoch),
                );
                os_controls::set_playback(&mut controls, playing, position);
            }
            notified = Instant::now();
        }
        if value.exhausted && value.sink.empty() {
            let position = value.position();
            let short = value.duration > 0.0 && position + 3.0 < value.duration;
            let mut event = NativeEvent::state(
                value.generation,
                if short { "error" } else { "ended" },
                position,
                value.duration,
            )
            .with_seek_epoch(value.seek_epoch);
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
