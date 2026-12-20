use super::*;

impl Worker {
    pub(super) fn work(&mut self, work: Work, state: &mut MusicSnapshot) -> AppResult<()> {
        match work {
            Work::Enqueue(tracks, mode) => {
                if let Some(id) = super::queue::enqueue(state, tracks, mode)? {
                    state.current_id = Some(id);
                    state.position = 0.0;
                    self.playing = true;
                    self.switch(state)?;
                } else if !self.loaded && !self.playing {
                    state.status = if state.current_id.is_some() {
                        MusicStatus::Paused
                    } else {
                        MusicStatus::Idle
                    };
                }
            }
            Work::Action(action) => match action {
                MusicAction::Play => {
                    if state.current_id.is_none() {
                        return Ok(());
                    }
                    self.playing = true;
                    if self.loaded {
                        if let Some(player) = &mut self.player {
                            player.control(&MusicAction::Play)?;
                        }
                        state.status = MusicStatus::Playing;
                    } else {
                        if state.status == MusicStatus::Ended {
                            state.position = 0.0;
                        }
                        self.switch(state)?;
                    }
                }
                MusicAction::Pause => {
                    self.playing = false;
                    if let Some(p) = &mut self.player {
                        p.control(&MusicAction::Pause)?;
                    }
                    state.status = if state.current_id.is_some() {
                        MusicStatus::Paused
                    } else {
                        MusicStatus::Idle
                    };
                }
                MusicAction::Stop | MusicAction::Clear => {
                    self.playing = false;
                    self.pending = false;
                    self.loaded = false;
                    self.generation = self.generation.wrapping_add(1);
                    if let Some(p) = &mut self.player {
                        p.control(&MusicAction::Stop)?;
                    }
                    self.playback_lease = None;
                    self.sleep_deadline = None;
                    state.sleep_timer = None;
                    if matches!(action, MusicAction::Clear) {
                        state.queue.clear();
                        state.current_id = None;
                        state.position = 0.0;
                        state.duration = 0.0;
                    }
                    state.status = if state.current_id.is_some() {
                        MusicStatus::Paused
                    } else {
                        MusicStatus::Idle
                    };
                    state.error = None;
                }
                MusicAction::Next | MusicAction::Previous => {
                    let previous = matches!(action, MusicAction::Previous);
                    if previous && state.position > 3.0 {
                        state.position = 0.0;
                        self.switch(state)?;
                    } else if let Some(index) = next_index(state, previous, false) {
                        state.current_id = Some(state.queue[index].id.clone());
                        state.position = 0.0;
                        self.playing = true;
                        self.switch(state)?;
                    } else {
                        self.end(state)?;
                    }
                }
                MusicAction::Jump(id) => {
                    if !state.queue.iter().any(|e| e.id == id) {
                        return Err(invalid());
                    }
                    state.current_id = Some(id);
                    state.position = 0.0;
                    self.playing = true;
                    self.switch(state)?;
                }
                MusicAction::Remove(id) => {
                    let Some(index) = state.queue.iter().position(|e| e.id == id) else {
                        return Err(invalid());
                    };
                    let current = state.current_id.as_deref() == Some(&id);
                    state.queue.remove(index);
                    if current {
                        state.current_id = state
                            .queue
                            .get(index.min(state.queue.len().saturating_sub(1)))
                            .map(|e| e.id.clone());
                        state.position = 0.0;
                        if state.current_id.is_none() {
                            self.playing = false;
                        }
                        self.switch(state)?;
                        if state.current_id.is_none() {
                            state.status = MusicStatus::Idle;
                            self.playback_lease = None;
                        }
                    }
                }
                MusicAction::RemoveMany(ids) => {
                    if ids.is_empty() || ids.len() > super::super::repository::MAX_QUEUE {
                        return Err(invalid());
                    }
                    let remove_set: std::collections::HashSet<String> = ids.into_iter().collect();
                    let current_pos = current_index(state);
                    let removed_current = state
                        .current_id
                        .as_ref()
                        .is_some_and(|id| remove_set.contains(id));
                    let before = state.queue.len();
                    state.queue.retain(|e| !remove_set.contains(&e.id));
                    if state.queue.len() == before {
                        return Ok(());
                    }
                    if removed_current {
                        let next_pos = current_pos
                            .unwrap_or(0)
                            .min(state.queue.len().saturating_sub(1));
                        state.current_id = state.queue.get(next_pos).map(|e| e.id.clone());
                        state.position = 0.0;
                        if state.current_id.is_none() {
                            self.playing = false;
                            state.duration = 0.0;
                        }
                        self.switch(state)?;
                        if state.current_id.is_none() {
                            state.status = MusicStatus::Idle;
                            self.playback_lease = None;
                        }
                    }
                }
                MusicAction::Reorder(ids) => reorder(&mut state.queue, &ids, |e| e.id.clone())?,
                MusicAction::Seek(position) => {
                    if !position.is_finite() || position < 0.0 || position > state.duration {
                        return Err(invalid());
                    }
                    if self.loaded {
                        if let Some(p) = &mut self.player {
                            p.control(&MusicAction::Seek(position))?;
                            if cfg!(desktop) {
                                self.seek_epoch += 1;
                            }
                        }
                    }
                    state.position = position;
                }
                MusicAction::Volume(volume) => {
                    if !volume.is_finite() || !(0.0..=1.0).contains(&volume) {
                        return Err(invalid());
                    }
                    if let Some(p) = &mut self.player {
                        p.control(&MusicAction::Volume(volume))?;
                    }
                    state.volume = volume;
                }
                MusicAction::Mode(mode) => state.mode = mode,
                MusicAction::SleepTimer(option) => match option {
                    MusicSleepTimerOption::Off => {
                        self.sleep_deadline = None;
                        state.sleep_timer = None;
                    }
                    MusicSleepTimerOption::AfterTrack => {
                        self.sleep_deadline = None;
                        state.sleep_timer = Some(MusicSleepTimer::AfterTrack);
                    }
                    MusicSleepTimerOption::Minutes { minutes } => {
                        if !(1..=480).contains(&minutes) {
                            return Err(invalid());
                        }
                        let secs = u64::from(minutes) * 60;
                        self.sleep_deadline = Some(Instant::now() + Duration::from_secs(secs));
                        let ends_at =
                            crate::storage::now_ms().saturating_add(i64::from(minutes) * 60_000);
                        state.sleep_timer = Some(MusicSleepTimer::Until {
                            ends_at_ms: ends_at as f64,
                        });
                    }
                },
            },
        }
        if let Some(entry) = state
            .queue
            .iter()
            .find(|e| Some(&e.id) == state.current_id.as_ref())
        {
            if state.duration <= 0.0 {
                state.duration = entry.track.duration_seconds;
            }
        }
        Ok(())
    }

    pub(super) fn expire_sleep_timer(&mut self) {
        self.sleep_deadline = None;
        let mut state = self.state.lock().clone();
        state.sleep_timer = None;
        if self
            .work(Work::Action(MusicAction::Pause), &mut state)
            .is_ok()
        {
            self.publish(state.clone());
            let _ = self.repository.save(&state);
        }
    }

    pub(super) fn resolve(&mut self) -> AppResult<()> {
        self.reap_resolvers();
        let state = self.state.lock();
        let Some(entry) = state
            .queue
            .iter()
            .find(|e| Some(&e.id) == state.current_id.as_ref())
        else {
            return Ok(());
        };
        let (track, source, assets, tx, generation, skip_local, lease) = (
            entry.track.clone(),
            self.source.clone(),
            self.assets.clone(),
            self.tx.clone(),
            self.generation,
            self.skip_local_retry,
            self.operations.begin()?,
        );
        drop(state);
        let handle = std::thread::Builder::new()
            .name("music-resolve".into())
            .spawn(move || {
                let local = if skip_local {
                    Ok(None)
                } else {
                    assets.repo().resolve_local_audio(&track.key())
                };
                let result = match local {
                    Ok(Some(local)) => Ok((
                        track,
                        MusicStream {
                            url: String::new(),
                            backups: vec![],
                            initialization: None,
                            index_range: None,
                            local_path: Some(local.path.to_string_lossy().into_owned()),
                        },
                        Some(local.kind),
                    )),
                    Ok(None) | Err(_) => source
                        .resolve(&track)
                        .map(|(resolved, stream)| (resolved, stream, None)),
                };
                let _ = tx.send(Message::Resolved(generation, Box::new(result), lease));
            })?;
        self.resolvers.push(handle);
        Ok(())
    }

    pub(super) fn load(
        &mut self,
        state: &mut MusicSnapshot,
        track: MusicTrack,
        stream: MusicStream,
        local_kind: Option<LocalAudioKind>,
    ) -> AppResult<()> {
        if self.player.is_none() {
            self.player = Some(Player::new(
                &self.app,
                self.listener.clone(),
                self.operations.clone(),
                self.diagnostics.clone(),
                self.activity.clone(),
                self.assets.repo().paths().covers_dir(),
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
        self.current_local_kind = local_kind;
        self.current_stream = local_kind.is_none().then(|| (track.key(), stream.clone()));
        let mut player_track = track.clone();
        if let Ok(Some(meta)) = self.assets.repo().playback_metadata_for(&track.key()) {
            player_track.title = meta.display_name;
            if let Some(creator) = meta.custom_creator {
                player_track.creator = creator;
            }
            #[cfg(desktop)]
            if let Some(cover_file) = meta.custom_artwork_file {
                player_track.artwork_url = format!("local-cover:{cover_file}");
            }
        }
        self.playback_lease = Some(self.operations.begin()?);
        if let Some(player) = &mut self.player {
            self.seek_epoch = 0;
            player.set_capabilities(queue_capabilities(state));
            player.load(
                self.generation,
                player_track,
                stream,
                state.position,
                state.volume,
                self.playing,
            )?;
        }
        self.loaded = true;
        Ok(())
    }

    pub(super) fn sync_capabilities(&mut self, state: &MusicSnapshot) {
        if let Some(player) = &mut self.player {
            player.set_capabilities(queue_capabilities(state));
        }
    }

    pub(super) fn release_local(&mut self, download_keys: Option<&[String]>) {
        let state = self.state.lock().clone();
        let current_key = state
            .queue
            .iter()
            .find(|e| Some(&e.id) == state.current_id.as_ref())
            .map(|e| e.track.key());
        let should_release = match download_keys {
            None => self.current_local_kind == Some(LocalAudioKind::Cache),
            Some(keys) => {
                self.current_local_kind == Some(LocalAudioKind::Download)
                    && current_key
                        .as_ref()
                        .is_some_and(|key| keys.iter().any(|target| target == key))
            }
        };
        if !should_release {
            return;
        }
        self.playing = false;
        self.loaded = false;
        self.current_local_kind = None;
        self.current_stream = None;
        self.playback_lease = None;
        self.generation = self.generation.wrapping_add(1);
        if let Some(player) = &mut self.player {
            let _ = player.control(&MusicAction::Stop);
        }
        let mut next = state;
        next.status = if next.current_id.is_some() {
            MusicStatus::Paused
        } else {
            MusicStatus::Idle
        };
        self.publish(next);
    }
}

fn current_index(state: &MusicSnapshot) -> Option<usize> {
    state
        .queue
        .iter()
        .position(|e| Some(&e.id) == state.current_id.as_ref())
}

pub(crate) fn queue_capabilities(state: &MusicSnapshot) -> QueueCapabilities {
    let queue_count = state.queue.len() as u32;
    let queue_index = current_index(state).unwrap_or(0) as u32;
    // Previous either restarts the current track (>3s) or jumps to the previous/first track.
    let can_previous = state.current_id.is_some() && !state.queue.is_empty();
    let can_next = next_index(state, false, false).is_some();
    QueueCapabilities {
        can_previous,
        can_next,
        queue_index,
        queue_count,
    }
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
