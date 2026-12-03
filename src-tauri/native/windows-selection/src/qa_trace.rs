use std::sync::atomic::{AtomicUsize, Ordering};

const MAX_EVENTS: usize = 256;

#[derive(Clone, Copy, Debug)]
pub enum QaStage {
    ForegroundChanged,
    MouseDownSampled,
    MouseUpSampled,
    MouseRecognized,
    MouseWindowMismatch,
    KeyboardRecognized,
    SelectAllHookUnavailable(i32),
    StaleBeforeRead,
    FocusRejected,
    RangeCountRejected,
    ClipboardFallback,
    FocusChangedDuringRead,
    ReadEmpty,
    ReadError(i32),
    StaleAfterRead,
    SelectionReady,
    StaleBeforeOffer,
    CandidateFiltered,
    CandidateOffered,
    CandidateFailed,
}

pub(crate) type Sink = fn(u64, QaStage);

pub(crate) struct QaTrace {
    sink: Option<Sink>,
    remaining: AtomicUsize,
}

impl QaTrace {
    pub(crate) fn new(sink: Option<Sink>) -> Self {
        Self {
            sink,
            remaining: AtomicUsize::new(MAX_EVENTS),
        }
    }

    pub(crate) fn enabled(&self) -> bool {
        self.sink.is_some()
    }

    pub(crate) fn record(&self, generation: u64, stage: QaStage) {
        let Some(sink) = self.sink else {
            return;
        };
        // The sampler, reader and UI thread share one budget per capture worker.
        if self
            .remaining
            .try_update(Ordering::Relaxed, Ordering::Relaxed, |remaining| {
                remaining.checked_sub(1)
            })
            .is_ok()
        {
            sink(generation, stage);
        }
    }
}

#[cfg(test)]
#[path = "qa_trace_tests.rs"]
mod tests;
