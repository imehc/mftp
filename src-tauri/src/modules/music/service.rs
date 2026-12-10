use super::{
    bilibili::Bilibili,
    invalid,
    model::*,
    repository::{reorder, MusicRepository},
};
use crate::{
    adapters::{
        activity_log::StorageActivityLog,
        music::{Listener, NativeEvent, Player},
    },
    core::{
        diagnostics::Diagnostics,
        operations::{OperationLease, Operations},
    },
    error::{AppError, AppResult},
    storage::Storage,
};
use parking_lot::Mutex;
use std::{
    sync::{
        mpsc::{self, Receiver, SyncSender},
        Arc,
    },
    thread::JoinHandle,
    time::{Duration, Instant},
};
use tauri::Emitter;

pub(crate) const STATE_EVENT: &str = "music://state";
pub(crate) const PROGRESS_EVENT: &str = "music://progress";
pub(crate) const LIBRARY_EVENT: &str = "music://library";

enum Work {
    Action(MusicAction),
    Enqueue(Vec<MusicTrack>, MusicEnqueueMode),
}
enum Message {
    Work(
        Work,
        tokio::sync::oneshot::Sender<AppResult<MusicSnapshot>>,
        OperationLease,
    ),
    NativeWake,
    Resolved(u32, AppResult<(MusicTrack, MusicStream)>, OperationLease),
    Shutdown,
}

#[derive(Default)]
pub(crate) struct MusicService {
    state: Arc<Mutex<MusicSnapshot>>,
    tx: Option<SyncSender<Message>>,
    worker: Mutex<Option<JoinHandle<()>>>,
    operations: Option<Arc<Operations>>,
}

impl MusicService {
    pub(crate) fn install(
        app: &tauri::AppHandle,
        storage: Storage,
        operations: Arc<Operations>,
        diagnostics: Arc<Diagnostics>,
    ) -> AppResult<Arc<Self>> {
        let repository = MusicRepository(storage.clone());
        let snapshot = if storage.reset_is_pending() {
            MusicSnapshot::default()
        } else {
            repository.restore()?
        };
        let state = Arc::new(Mutex::new(snapshot));
        let (tx, rx) = mpsc::sync_channel(64);
        let (sender, shared, app, ops) =
            (tx.clone(), state.clone(), app.clone(), operations.clone());
        let worker = std::thread::Builder::new()
            .name("music-session".into())
            .spawn(move || {
                let activity = Arc::new(StorageActivityLog(storage));
                let source = match Bilibili::new(diagnostics.clone(), activity.clone()) {
                    Ok(source) => source,
                    Err(error) => {
                        shared.lock().error = Some(error);
                        return;
                    }
                };
                let inbox = Arc::new(Mutex::new(super::native_inbox::NativeInbox::default()));
                let listener: Listener = Arc::new({
                    let sender = sender.clone();
                    let inbox = inbox.clone();
                    move |event| {
                        inbox.lock().push(event);
                        let _ = sender.try_send(Message::NativeWake);
                    }
                });
                let mut worker = Worker {
                    app,
                    state: shared,
                    tx: sender,
                    repository,
                    source,
                    operations: ops,
                    diagnostics,
                    activity,
                    listener,
                    inbox,
                    player: None,
                    resolver: None,
                    generation: 0,
                    pending: false,
                    playing: false,
                    loaded: false,
                    counted: false,
                    initial_position: 0.0,
                    retried: false,
                    saved: Instant::now(),
                    playback_lease: None,
                };
                worker.run(rx);
            })?;
        Ok(Arc::new(Self {
            state,
            tx: Some(tx),
            worker: Mutex::new(Some(worker)),
            operations: Some(operations),
        }))
    }

    pub(crate) fn snapshot(&self) -> MusicSnapshot {
        self.state.lock().clone()
    }

    pub(crate) fn is_busy(&self) -> AppResult<bool> {
        Ok(!self.state.lock().queue.is_empty())
    }

    async fn request(&self, work: Work) -> AppResult<MusicSnapshot> {
        let lease = self.operations.as_ref().ok_or_else(unavailable)?.begin()?;
        let (tx, rx) = tokio::sync::oneshot::channel();
        self.tx
            .as_ref()
            .ok_or_else(unavailable)?
            .try_send(Message::Work(work, tx, lease))
            .map_err(|_| unavailable())?;
        rx.await.map_err(|_| unavailable())?
    }

    pub(crate) async fn action(&self, action: MusicAction) -> AppResult<MusicSnapshot> {
        self.request(Work::Action(action)).await
    }

    pub(crate) async fn enqueue(
        &self,
        tracks: Vec<MusicTrack>,
        mode: MusicEnqueueMode,
    ) -> AppResult<MusicSnapshot> {
        self.request(Work::Enqueue(tracks, mode)).await
    }

    pub(crate) fn shutdown(&self) {
        if let Some(tx) = &self.tx {
            let _ = tx.send(Message::Shutdown);
        }
        if let Some(worker) = self.worker.lock().take() {
            if worker.join().is_err() {
                crate::runtime_log!("Music session worker failed");
            }
        }
    }
}

fn unavailable() -> AppError {
    AppError::external("music:player", "Music session unavailable or busy")
}

struct Worker {
    app: tauri::AppHandle,
    state: Arc<Mutex<MusicSnapshot>>,
    tx: SyncSender<Message>,
    repository: MusicRepository,
    source: Bilibili,
    operations: Arc<Operations>,
    diagnostics: Arc<Diagnostics>,
    activity: Arc<StorageActivityLog>,
    listener: Listener,
    inbox: Arc<Mutex<super::native_inbox::NativeInbox>>,
    player: Option<Player>,
    resolver: Option<JoinHandle<()>>,
    generation: u32,
    pending: bool,
    playing: bool,
    loaded: bool,
    counted: bool,
    initial_position: f64,
    retried: bool,
    saved: Instant,
    playback_lease: Option<OperationLease>,
}

impl Worker {
    fn run(&mut self, rx: Receiver<Message>) {
        while let Ok(message) = rx.recv() {
            match message {
                Message::Shutdown => break,
                Message::Work(work, reply, _lease) => {
                    let mut state = self.state.lock().clone();
                    let result = self.work(work, &mut state);
                    if result.is_ok() {
                        self.publish(state.clone());
                        if let Err(error) = self.repository.save(&state) {
                            state.error = Some(error);
                            self.publish(state.clone());
                        }
                    }
                    let _ = reply.send(result.map(|()| self.state.lock().clone()));
                }
                Message::Resolved(generation, result, _lease) => {
                    if let Some(worker) = self.resolver.take() {
                        let _ = worker.join();
                    }
                    if generation == self.generation {
                        let mut state = self.state.lock().clone();
                        match result
                            .and_then(|(track, stream)| self.load(&mut state, track, stream))
                        {
                            Ok(()) => self.publish(state),
                            Err(error) => self.fail(error),
                        }
                    }
                }
                Message::NativeWake => {}
            }
            let events = self.inbox.lock().drain();
            for event in events {
                self.native(event);
            }
            if self.pending && self.resolver.is_none() {
                self.pending = false;
                if let Err(error) = self.resolve() {
                    self.fail(error);
                }
            }
        }
        // Resolves are bounded network reads; completion is actual thread exit.
        // Drain their result channel before joining, so shutdown cannot deadlock.
        if let Some(player) = &mut self.player {
            player.shutdown();
        }
        while self.resolver.as_ref().is_some_and(|w| !w.is_finished()) {
            let _ = rx.recv_timeout(Duration::from_millis(100));
        }
        if let Some(worker) = self.resolver.take() {
            let _ = worker.join();
        }
        let mut state = self.state.lock().clone();
        state.status = if state.queue.is_empty() {
            MusicStatus::Idle
        } else {
            MusicStatus::Paused
        };
        if let Err(error) = self.repository.save(&state) {
            crate::runtime_log!("Music session save failed: {}", error.code);
        }
    }

    fn publish(&self, mut state: MusicSnapshot) {
        state.revision = self.state.lock().revision.wrapping_add(1);
        *self.state.lock() = state.clone();
        if let Err(error) = self.app.emit(STATE_EVENT, &state) {
            crate::runtime_log!("Music event failed: {}", AppError::from(error).code);
        }
    }

    fn switch(&mut self, state: &mut MusicSnapshot) -> AppResult<()> {
        if let Some(player) = &mut self.player {
            player.control(&MusicAction::Stop)?;
        }
        self.generation = self.generation.wrapping_add(1);
        self.loaded = false;
        self.counted = false;
        self.retried = false;
        self.initial_position = state.position;
        state.error = None;
        state.status = if self.playing {
            MusicStatus::Loading
        } else {
            MusicStatus::Paused
        };
        self.pending = state.current_id.is_some() && self.playing;
        Ok(())
    }

    fn resolve(&mut self) -> AppResult<()> {
        let state = self.state.lock();
        let Some(entry) = state
            .queue
            .iter()
            .find(|e| Some(&e.id) == state.current_id.as_ref())
        else {
            return Ok(());
        };
        let (track, source, tx, generation, lease) = (
            entry.track.clone(),
            self.source.clone(),
            self.tx.clone(),
            self.generation,
            self.operations.begin()?,
        );
        self.resolver = Some(
            std::thread::Builder::new()
                .name("music-resolve".into())
                .spawn(move || {
                    let result = source.resolve(&track);
                    let _ = tx.send(Message::Resolved(generation, result, lease));
                })?,
        );
        Ok(())
    }

    fn load(
        &mut self,
        state: &mut MusicSnapshot,
        track: MusicTrack,
        stream: MusicStream,
    ) -> AppResult<()> {
        if self.player.is_none() {
            self.player = Some(Player::new(
                &self.app,
                self.listener.clone(),
                self.operations.clone(),
                self.diagnostics.clone(),
                self.activity.clone(),
            )?);
        }
        if let Some(entry) = state
            .queue
            .iter_mut()
            .find(|e| Some(&e.id) == state.current_id.as_ref())
        {
            entry.track = track.clone();
        }
        state.duration = track.duration_seconds;
        self.playback_lease = Some(self.operations.begin()?);
        if let Some(player) = &mut self.player {
            player.load(
                self.generation,
                track,
                stream,
                state.position,
                state.volume,
                self.playing,
            )?;
        }
        self.loaded = true;
        Ok(())
    }

    fn native(&mut self, event: NativeEvent) {
        let mut state = self.state.lock().clone();
        let system_action = event.event == "action" || event.event == "toggle";
        if event.generation != self.generation
            && !(cfg!(desktop) && system_action && event.generation == 0)
        {
            return;
        }
        if event.event == "action" || event.event == "toggle" {
            let action = event.action.unwrap_or(if self.playing {
                MusicAction::Pause
            } else {
                MusicAction::Play
            });
            match self.work(Work::Action(action), &mut state) {
                Ok(()) => self.publish(state),
                Err(error) => self.fail(error),
            }
            return;
        }
        if event.generation != self.generation || !self.loaded {
            return;
        }
        if event.position.is_finite() {
            state.position = event.position.clamp(0.0, state.duration.max(0.0));
        }
        if event.duration.is_finite() && event.duration > 0.0 {
            state.duration = event.duration;
        }
        match event.event.as_str() {
            "playing" | "paused" => {
                state.status = if self.playing && event.event == "playing" {
                    MusicStatus::Playing
                } else {
                    MusicStatus::Paused
                };
                if !self.playing {
                    if let Some(p) = &mut self.player {
                        let _ = p.control(&MusicAction::Pause);
                    }
                }
                if !self.counted
                    && state.status == MusicStatus::Playing
                    && state.position > self.initial_position + 0.1
                {
                    if let Some(entry) = state
                        .queue
                        .iter()
                        .find(|e| Some(&e.id) == state.current_id.as_ref())
                    {
                        self.counted = true;
                        if let Err(error) = self.repository.played(entry.track.clone()) {
                            state.error = Some(error);
                        }
                        let _ = self.app.emit(LIBRARY_EVENT, ());
                    }
                }
            }
            "ended" => {
                if let Some(index) = next_index(&state, false, true) {
                    state.current_id = Some(state.queue[index].id.clone());
                    state.position = 0.0;
                    if let Err(error) = self.switch(&mut state) {
                        self.fail(error);
                        return;
                    }
                } else if let Err(error) = self.end(&mut state) {
                    self.fail(error);
                    return;
                }
                self.publish(state);
                return;
            }
            "error" => {
                if !self.retried && self.playing {
                    self.retried = true;
                    self.loaded = false;
                    self.generation = self.generation.wrapping_add(1);
                    self.pending = true;
                    if let Some(p) = &mut self.player {
                        let _ = p.control(&MusicAction::Stop);
                    }
                    state.status = MusicStatus::Loading;
                    self.publish(state);
                } else {
                    self.fail(event.error.unwrap_or_else(|| {
                        AppError::external("music:player", "Native audio playback failed")
                    }));
                }
                return;
            }
            _ => return,
        }
        // Progress messages carry no queue, keeping long queues out of the tick path.
        let progress = MusicProgress {
            revision: state.revision,
            current_id: state.current_id.clone(),
            status: state.status,
            position: state.position,
            duration: state.duration,
            error: state.error.clone(),
        };
        *self.state.lock() = state.clone();
        let _ = self.app.emit(PROGRESS_EVENT, progress);
        if self.saved.elapsed() >= Duration::from_secs(5) {
            if let Err(error) = self.repository.save(&state) {
                state.error = Some(error);
                self.publish(state);
            }
            self.saved = Instant::now();
        }
    }

    fn end(&mut self, state: &mut MusicSnapshot) -> AppResult<()> {
        self.playing = false;
        self.loaded = false;
        self.playback_lease = None;
        if let Some(player) = &mut self.player {
            player.control(&MusicAction::Stop)?;
        }
        state.status = MusicStatus::Ended;
        Ok(())
    }

    fn fail(&mut self, error: AppError) {
        if let Some(player) = &mut self.player {
            let _ = player.control(&MusicAction::Stop);
        }
        self.playing = false;
        self.loaded = false;
        self.playback_lease = None;
        let mut state = self.state.lock().clone();
        state.status = MusicStatus::Error;
        state.error = Some(error);
        self.publish(state);
    }
}

fn current_index(state: &MusicSnapshot) -> Option<usize> {
    state
        .queue
        .iter()
        .position(|e| Some(&e.id) == state.current_id.as_ref())
}

pub(crate) fn next_index(state: &MusicSnapshot, previous: bool, automatic: bool) -> Option<usize> {
    let current = current_index(state)?;
    let length = state.queue.len();
    if automatic && state.mode == MusicMode::RepeatOne {
        return Some(current);
    }
    if state.mode == MusicMode::Shuffle && length > 1 {
        let bytes = uuid::Uuid::new_v4();
        let random = usize::from(bytes.as_bytes()[0]) * 256 + usize::from(bytes.as_bytes()[1]);
        return Some((current + 1 + random % (length - 1)) % length);
    }
    if previous {
        return Some(if current > 0 {
            current - 1
        } else if state.mode == MusicMode::Loop {
            length - 1
        } else {
            0
        });
    }
    if current + 1 < length {
        Some(current + 1)
    } else if state.mode == MusicMode::Loop {
        Some(0)
    } else {
        None
    }
}

#[cfg(test)]
#[path = "service_tests.rs"]
mod tests;

#[path = "service_actions.rs"]
mod actions;
