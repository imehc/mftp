use super::*;

impl Worker {
    pub(super) fn work(&mut self, work: Work, state: &mut MusicSnapshot) -> AppResult<()> {
        match work {
            Work::Enqueue(tracks, mode) => {
                if let Some(id) = super::super::queue::enqueue(state, tracks, mode)? {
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
                MusicAction::Reorder(ids) => reorder(&mut state.queue, &ids, |e| e.id.clone())?,
                MusicAction::Seek(position) => {
                    if !position.is_finite() || position < 0.0 || position > state.duration {
                        return Err(invalid());
                    }
                    if self.loaded {
                        if let Some(p) = &mut self.player {
                            p.control(&MusicAction::Seek(position))?;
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
            },
        }
        if let Some(entry) = state
            .queue
            .iter()
            .find(|e| Some(&e.id) == state.current_id.as_ref())
        {
            state.duration = entry.track.duration_seconds;
        }
        Ok(())
    }
}
