use std::time::{Duration, Instant};

#[cfg(windows)]
pub(super) mod hook;

#[derive(Clone, Copy, Default)]
struct SelectAll(Option<Press>);

#[derive(Clone, Copy)]
struct Press {
    window: isize,
    deadline: Instant,
}

impl SelectAll {
    fn press(&mut self, window: isize, now: Instant) {
        self.0 = (window != 0).then_some(Press {
            window,
            deadline: now + Duration::from_millis(1600),
        });
    }

    fn take(&mut self, window: isize, now: Instant, keys_held: impl FnOnce() -> bool) -> bool {
        let Some(press) = self.0 else {
            return false;
        };
        if press.window != window || now > press.deadline {
            self.0 = None;
            return false;
        }
        // Wait for Ctrl as well as A so the existing copy fallback can run.
        if keys_held() {
            return false;
        }
        self.0 = None;
        true
    }
}

#[cfg(test)]
#[path = "select_all_tests.rs"]
mod tests;
