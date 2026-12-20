use super::{
    actions::next_index, native_inbox, Bilibili, Diagnostics, Listener, LocalAudioKind, Message,
    MusicAction, MusicAssetCoordinator, MusicProgress, MusicRepository, MusicSleepTimer,
    MusicSnapshot, MusicStatus, MusicStream, NativeEvent, OperationLease, Operations, Player,
    StorageActivityLog, Work, LIBRARY_EVENT, PROGRESS_EVENT, STATE_EVENT,
};
use crate::error::{AppError, AppResult};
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

pub(super) struct Worker {
    pub(super) app: tauri::AppHandle,
    pub(super) state: Arc<Mutex<MusicSnapshot>>,
    pub(super) tx: SyncSender<Message>,
    pub(super) repository: MusicRepository,
    pub(super) source: Bilibili,
    pub(super) assets: Arc<MusicAssetCoordinator>,
    pub(super) operations: Arc<Operations>,
    pub(super) diagnostics: Arc<Diagnostics>,
    pub(super) activity: Arc<StorageActivityLog>,
    pub(super) listener: Listener,
    pub(super) inbox: Arc<Mutex<native_inbox::NativeInbox>>,
    pub(super) player: Option<Player>,
    pub(super) resolvers: Vec<JoinHandle<()>>,
    pub(super) generation: u32,
    pub(super) seek_epoch: u64,
    pub(super) pending: bool,
    pub(super) playing: bool,
    pub(super) loaded: bool,
    pub(super) counted: bool,
    pub(super) initial_position: f64,
    pub(super) retried: bool,
    pub(super) skip_local_retry: bool,
    pub(super) saved: Instant,
    pub(super) playback_lease: Option<OperationLease>,
    pub(super) current_local_kind: Option<LocalAudioKind>,
    pub(super) current_stream: Option<(String, MusicStream)>,
    pub(super) sleep_deadline: Option<Instant>,
}

impl Worker {
    pub(super) fn run(&mut self, rx: Receiver<Message>) {
        loop {
            let received = match self.sleep_deadline {
                Some(deadline) => {
                    let wait = deadline.saturating_duration_since(Instant::now());
                    match rx.recv_timeout(wait) {
                        Ok(message) => Some(message),
                        Err(mpsc::RecvTimeoutError::Timeout) => None,
                        Err(mpsc::RecvTimeoutError::Disconnected) => break,
                    }
                }
                None => match rx.recv() {
                    Ok(message) => Some(message),
                    Err(_) => break,
                },
            };
            if let Some(message) = received {
                match message {
                    Message::Shutdown => break,
                    Message::Work(work, reply, _lease) => {
                        let mut state = self.state.lock().clone();
                        let result = self.work(work, &mut state);
                        if result.is_ok() {
                            self.sync_capabilities(&state);
                            self.publish(state.clone());
                            if let Err(error) = self.repository.save(&state) {
                                state.error = Some(error);
                                self.publish(state.clone());
                            }
                        }
                        let _ = reply.send(result.map(|()| self.state.lock().clone()));
                    }
                    Message::Resolved(generation, result, _lease) => {
                        self.reap_resolvers();
                        if generation == self.generation {
                            let mut state = self.state.lock().clone();
                            match (*result).and_then(|(track, stream, local_kind)| {
                                self.load(&mut state, track, stream, local_kind)
                            }) {
                                Ok(()) => self.publish(state),
                                Err(error) => self.fail(error),
                            }
                        }
                    }
                    Message::ReleaseLocalPlayback(download_keys, reply) => {
                        self.release_local(download_keys.as_deref());
                        let _ = reply.send(());
                    }
                    Message::NativeWake => {}
                }
            }
            if self
                .sleep_deadline
                .is_some_and(|deadline| Instant::now() >= deadline)
            {
                self.expire_sleep_timer();
            }
            let events = self.inbox.lock().drain();
            for event in events {
                self.native(event);
            }
            if self.pending {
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
        while self.resolvers.iter().any(|w| !w.is_finished()) {
            let _ = rx.recv_timeout(Duration::from_millis(100));
        }
        for worker in self.resolvers.drain(..) {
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

    pub(super) fn publish(&self, mut state: MusicSnapshot) {
        state.revision = self.state.lock().revision.wrapping_add(1);
        *self.state.lock() = state.clone();
        if let Err(error) = self.app.emit(STATE_EVENT, &state) {
            crate::runtime_log!("Music event failed: {}", AppError::from(error).code);
        }
    }

    pub(super) fn reap_resolvers(&mut self) {
        let mut remaining = Vec::with_capacity(self.resolvers.len());
        for handle in self.resolvers.drain(..) {
            if handle.is_finished() {
                let _ = handle.join();
            } else {
                remaining.push(handle);
            }
        }
        self.resolvers = remaining;
    }

    pub(super) fn switch(&mut self, state: &mut MusicSnapshot) -> AppResult<()> {
        if let Some(player) = &mut self.player {
            // Pause instead of Stop while transitioning to another active track so Android
            // MediaSession notifications and iOS Now Playing stay mounted without flashing away.
            let action = if self.playing && state.current_id.is_some() {
                MusicAction::Pause
            } else {
                MusicAction::Stop
            };
            player.control(&action)?;
        }
        self.generation = self.generation.wrapping_add(1);
        self.loaded = false;
        self.counted = false;
        self.retried = false;
        self.skip_local_retry = false;
        self.current_local_kind = None;
        self.current_stream = None;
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
                Ok(()) => {
                    self.sync_capabilities(&state);
                    self.publish(state);
                }
                Err(error) => self.fail(error),
            }
            return;
        }
        if event.generation != self.generation || !self.loaded {
            return;
        }
        // Discard pre-seek progress ticks already buffered in NativeInbox.
        if cfg!(desktop)
            && matches!(event.event.as_str(), "playing" | "paused")
            && event.seek_epoch < self.seek_epoch
        {
            return;
        }
        // Update duration before clamping position so accurate decoder duration
        // takes effect on the very first event instead of clamping against stale metadata.
        if event.duration.is_finite() && event.duration > 0.0 {
            state.duration = event.duration;
        }
        if event.position.is_finite() {
            state.position = if state.duration > 0.0 {
                event.position.clamp(0.0, state.duration)
            } else {
                event.position.max(0.0)
            };
        }
        let prev_status = state.status;
        match event.event.as_str() {
            "playing" | "paused" => {
                state.status = if self.playing && event.event == "playing" {
                    MusicStatus::Playing
                } else {
                    MusicStatus::Paused
                };
                if !self.playing && event.event == "playing" {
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
                        if self.current_local_kind.is_none() {
                            let prefetched = self
                                .current_stream
                                .as_ref()
                                .filter(|(key, _)| *key == entry.track.key())
                                .map(|(_, stream)| stream.clone());
                            self.assets.enqueue_cache(entry.track.clone(), prefetched);
                        }
                        let _ = self.app.emit(LIBRARY_EVENT, ());
                    }
                }
            }
            "ended" => {
                if state.sleep_timer == Some(MusicSleepTimer::AfterTrack) {
                    state.sleep_timer = None;
                    self.sleep_deadline = None;
                    if let Err(error) = self.end(&mut state) {
                        self.fail(error);
                        return;
                    }
                } else if let Some(index) = next_index(&state, false, true) {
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
                    if self.current_local_kind == Some(LocalAudioKind::Cache) {
                        if let Some(entry) = state
                            .queue
                            .iter()
                            .find(|e| Some(&e.id) == state.current_id.as_ref())
                        {
                            if let Ok(Some(path)) =
                                self.assets.repo().remove_cache_entry(&entry.track.key())
                            {
                                let _ = std::fs::remove_file(path);
                            }
                        }
                    } else if self.current_local_kind == Some(LocalAudioKind::Download) {
                        // Keep the user's downloaded file intact, but bypass it on retry so
                        // online streaming can still recover playback if local decode fails.
                        self.skip_local_retry = true;
                    }
                    self.retried = true;
                    self.loaded = false;
                    self.current_local_kind = None;
                    self.current_stream = None;
                    self.generation = self.generation.wrapping_add(1);
                    self.pending = true;
                    if let Some(p) = &mut self.player {
                        let _ = p.control(&MusicAction::Pause);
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
        // Publish full state when status transitions (e.g. loading -> playing) so the UI
        // never stays stuck on a stale status; regular ticks only emit lightweight progress.
        if state.status != prev_status {
            self.publish(state.clone());
        } else {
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
        }
        if self.saved.elapsed() >= Duration::from_secs(5) {
            if let Err(error) = self.repository.save(&state) {
                state.error = Some(error);
                self.publish(state);
            }
            self.saved = Instant::now();
        }
    }

    pub(super) fn end(&mut self, state: &mut MusicSnapshot) -> AppResult<()> {
        self.playing = false;
        self.loaded = false;
        self.playback_lease = None;
        if let Some(player) = &mut self.player {
            player.control(&MusicAction::Stop)?;
        }
        state.status = MusicStatus::Ended;
        Ok(())
    }

    pub(super) fn fail(&mut self, error: AppError) {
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
