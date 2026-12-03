use std::time::{Duration, Instant};

#[derive(Default)]
pub(crate) struct Gestures {
    down: Option<(i32, i32)>,
    last_click: Option<(Instant, (i32, i32))>,
    keyboard: bool,
}

#[derive(Debug, PartialEq, Eq)]
pub(crate) enum Gesture {
    Begin,
    Mouse,
    Keyboard,
}

impl Gestures {
    pub(crate) fn update(
        &mut self,
        point: (i32, i32),
        left: bool,
        shift_nav: bool,
        now: Instant,
        double_click: Duration,
    ) -> Option<Gesture> {
        let keyboard = std::mem::replace(&mut self.keyboard, shift_nav);
        if left && self.down.is_none() {
            self.down = Some(point);
            return Some(Gesture::Begin);
        }
        if !left {
            if let Some(start) = self.down.take() {
                let near = |p: (i32, i32)| p.0.abs_diff(point.0) <= 3 && p.1.abs_diff(point.1) <= 3;
                let last = self.last_click.take();
                if !near(start)
                    || last.is_some_and(|(t, p)| now.duration_since(t) <= double_click && near(p))
                {
                    return Some(Gesture::Mouse);
                }
                self.last_click = Some((now, point));
            }
            if shift_nav && !keyboard {
                return Some(Gesture::Begin);
            }
            if !shift_nav && keyboard {
                return Some(Gesture::Keyboard);
            }
        }
        None
    }
}

#[cfg(test)]
#[path = "gesture_tests.rs"]
mod tests;
