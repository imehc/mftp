use super::{SelectionCandidate, SelectionSource};

pub(super) const MAX_SELECTION_BYTES: usize = 32 * 1024;

#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum SelectionTarget {
    Main,
    Panel,
    Pending,
}

struct CurrentSelection {
    candidate: SelectionCandidate,
    in_main: bool,
}

pub(super) struct Dismissed {
    pub(super) current: Option<SelectionTarget>,
    pub(super) pending: bool,
}

pub(super) enum OfferOutcome {
    Panel(Dismissed),
    Pending { replaced: bool },
}

pub(super) struct SelectionState {
    current: Option<CurrentSelection>,
    pending: Option<SelectionCandidate>,
}

impl SelectionState {
    pub(super) const fn new() -> Self {
        Self {
            current: None,
            pending: None,
        }
    }

    pub(super) fn snapshot(&self, target: SelectionTarget) -> Option<SelectionCandidate> {
        if target == SelectionTarget::Pending {
            return self.pending.as_ref().map(|candidate| SelectionCandidate {
                id: candidate.id.clone(),
                text: String::new(),
                expanded: candidate.expanded,
                pinned: candidate.pinned,
                too_long: candidate.too_long,
                source: candidate.source,
                waiting_for_request_id: candidate.waiting_for_request_id.clone(),
            });
        }
        self.current
            .as_ref()
            .filter(|item| item.in_main == (target == SelectionTarget::Main))
            .map(|item| item.candidate.clone())
    }

    #[cfg(windows)]
    pub(super) fn is_pinned(&self) -> bool {
        self.panel().is_some_and(|item| item.pinned)
    }

    pub(super) fn in_main(&self) -> bool {
        self.current.as_ref().is_some_and(|item| item.in_main)
    }

    pub(super) fn offer(
        &mut self,
        mut candidate: SelectionCandidate,
        cancel: impl FnOnce(),
    ) -> OfferOutcome {
        if self.panel().is_some_and(|item| item.pinned) {
            candidate.expanded = false;
            return OfferOutcome::Pending {
                replaced: self.pending.replace(candidate).is_some(),
            };
        }
        let dismissed = self.dismiss(cancel);
        self.current = Some(CurrentSelection {
            candidate,
            in_main: false,
        });
        OfferOutcome::Panel(dismissed)
    }

    pub(super) fn dismiss(&mut self, cancel: impl FnOnce()) -> Dismissed {
        let pending = self.dismiss_pending();
        let current = self.current.take().map(|item| {
            cancel();
            if item.in_main {
                SelectionTarget::Main
            } else {
                SelectionTarget::Panel
            }
        });
        Dismissed { current, pending }
    }

    pub(super) fn dismiss_pending(&mut self) -> bool {
        self.pending.take().is_some()
    }

    pub(super) fn promote_pending(
        &mut self,
        id: &str,
        cancel: impl FnOnce() -> Option<String>,
    ) -> bool {
        if !self.panel().is_some_and(|item| item.pinned) || !self.pending_has(id) {
            return false;
        }
        let Some(mut candidate) = self.pending.take() else {
            return false;
        };
        // The card can wait for the worker it replaced, even while that worker drains.
        candidate.waiting_for_request_id = cancel();
        candidate.expanded = true;
        candidate.pinned = true;
        self.current = Some(CurrentSelection {
            candidate,
            in_main: false,
        });
        true
    }

    pub(super) fn accepts_translation(&self, id: Option<&str>, text: &str) -> bool {
        self.panel().is_some_and(|item| {
            Some(item.id.as_str()) == id && item.expanded && !item.too_long && item.text == text
        })
    }

    pub(super) fn can_present(&self, id: &str, expanded: bool) -> bool {
        self.panel()
            .is_some_and(|item| item.id == id && item.expanded == expanded)
    }

    pub(super) fn panel_has(&self, id: &str) -> bool {
        self.panel().is_some_and(|item| item.id == id)
    }

    pub(super) fn pending_has(&self, id: &str) -> bool {
        self.pending.as_ref().is_some_and(|item| item.id == id)
    }

    pub(super) fn expand(&mut self, id: &str) -> bool {
        let Some(item) = self.panel_mut(id) else {
            return false;
        };
        item.expanded = true;
        true
    }

    pub(super) fn set_pinned(&mut self, id: &str, pinned: bool) -> bool {
        let Some(item) = self
            .panel_mut(id)
            .filter(|item| item.expanded && (!pinned || !item.too_long))
        else {
            return false;
        };
        item.pinned = pinned;
        true
    }

    pub(super) fn handoff(&mut self, id: &str, cancel: impl FnOnce()) -> bool {
        let Some(item) = self
            .current
            .as_mut()
            .filter(|item| !item.in_main && item.candidate.id == id)
            .filter(|item| item.candidate.expanded && !item.candidate.too_long)
        else {
            return false;
        };
        item.in_main = true;
        item.candidate.pinned = false;
        cancel();
        true
    }

    fn panel(&self) -> Option<&SelectionCandidate> {
        self.current
            .as_ref()
            .filter(|item| !item.in_main)
            .map(|item| &item.candidate)
    }

    fn panel_mut(&mut self, id: &str) -> Option<&mut SelectionCandidate> {
        self.current
            .as_mut()
            .filter(|item| !item.in_main && item.candidate.id == id)
            .map(|item| &mut item.candidate)
    }
}

pub(super) fn new_candidate(
    text: &str,
    expanded: bool,
    too_long: bool,
    source: SelectionSource,
) -> Option<SelectionCandidate> {
    // Native oversized events have already verified text in a bounded read.
    // Supplied content must pass the same check before it can become an error card.
    if (!text.is_empty() || !too_long)
        && (text.contains('\0') || !text.chars().any(char::is_alphanumeric))
    {
        return None;
    }
    let too_long = too_long || text.len() > MAX_SELECTION_BYTES;
    let text = if too_long { "" } else { text.trim() };
    Some(SelectionCandidate {
        id: uuid::Uuid::new_v4().to_string(),
        text: text.into(),
        expanded: expanded || too_long,
        pinned: false,
        too_long,
        source,
        waiting_for_request_id: None,
    })
}

#[cfg(test)]
#[path = "state_tests.rs"]
mod tests;
