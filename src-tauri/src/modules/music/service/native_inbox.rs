use crate::{adapters::music::NativeEvent, error::AppError};
use std::collections::VecDeque;

/// Ticks are replaceable; terminal events and user controls are not.
#[derive(Default)]
pub(super) struct NativeInbox {
    progress: Option<NativeEvent>,
    events: VecDeque<NativeEvent>,
}

impl NativeInbox {
    pub(super) fn push(&mut self, event: NativeEvent) {
        if matches!(event.event.as_str(), "playing" | "paused") {
            self.progress = Some(event);
        } else if self.events.len() < 64 {
            self.events.push_back(event);
        } else {
            // Fail visibly under an abnormal control flood instead of silently
            // losing end-of-track and leaving playback stuck forever.
            self.events.clear();
            let mut failure = NativeEvent::state(event.generation, "error", 0.0, 0.0);
            failure.error = Some(AppError::external(
                "music:player",
                "Native music event buffer exceeded",
            ));
            self.events.push_back(failure);
        }
    }

    pub(super) fn drain(&mut self) -> Vec<NativeEvent> {
        self.progress
            .take()
            .into_iter()
            .chain(self.events.drain(..))
            .collect()
    }
}

#[cfg(test)]
#[path = "native_inbox_tests.rs"]
mod tests;
