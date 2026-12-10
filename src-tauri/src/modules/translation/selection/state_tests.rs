use super::{new_candidate, OfferOutcome, SelectionState, SelectionTarget, MAX_SELECTION_BYTES};
use crate::modules::translation::selection::SelectionSource;
use std::cell::Cell;

#[test]
fn stale_selection_cannot_present_close_or_start_translation() {
    let mut state = SelectionState::new();
    let first = new_candidate("first", true, false, SelectionSource::Mouse).unwrap();
    let second = new_candidate("second", false, false, SelectionSource::Keyboard).unwrap();
    let first_id = first.id.clone();
    let second_id = second.id.clone();

    assert!(matches!(
        state.offer(first, || panic!("no active selection")),
        OfferOutcome::Panel(_)
    ));
    let cancelled = Cell::new(false);
    let replaced = state.offer(second, || cancelled.set(true));
    assert!(matches!(replaced, OfferOutcome::Panel(previous)
        if previous.current == Some(SelectionTarget::Panel) && !previous.pending));
    assert!(cancelled.get());
    assert!(!state.can_present(&first_id, true));
    assert!(!state.panel_has(&first_id));
    assert!(!state.accepts_translation(Some(&first_id), "first"));
    assert!(!state.accepts_translation(Some(&second_id), "second"));
    assert!(state.expand(&second_id));
    assert!(!state.expand(&second_id));
    assert!(state.can_present(&second_id, true));
    assert!(!state.can_present(&second_id, false));
    assert!(!state.accepts_translation(Some(&second_id), "first"));
    assert!(state.accepts_translation(Some(&second_id), "second"));
}

#[test]
fn pinned_panel_promotes_only_the_latest_pending_selection() {
    let mut state = SelectionState::new();
    let pinned = new_candidate("pinned", true, false, SelectionSource::Mouse).unwrap();
    let pinned_id = pinned.id.clone();
    state.offer(pinned, || {});
    assert!(state.set_pinned(&pinned_id, true));
    let old = new_candidate("old", false, false, SelectionSource::Mouse).unwrap();
    let old_id = old.id.clone();
    let latest = new_candidate("latest", true, false, SelectionSource::Service).unwrap();
    let latest_id = latest.id.clone();

    assert!(matches!(
        state.offer(old, || panic!("pinned job still owns the panel")),
        OfferOutcome::Pending
    ));
    assert!(matches!(
        state.offer(latest, || panic!("pinned job still owns the panel")),
        OfferOutcome::Pending
    ));
    let pending = state.snapshot(SelectionTarget::Pending).unwrap();
    assert_eq!(pending.id, latest_id);
    assert!(pending.text.is_empty());
    assert!(!pending.expanded);
    assert!(!state.pending_has(&old_id));
    assert!(!state.promote_pending(&old_id, || panic!("stale ID cancelled the job")));
    assert!(state.promote_pending(&latest_id, || Some("cancelled-request".into())));
    let shown = state.snapshot(SelectionTarget::Panel).unwrap();
    assert_eq!(
        shown.waiting_for_request_id.as_deref(),
        Some("cancelled-request")
    );
    assert!(shown.pinned);
    assert!(state.accepts_translation(Some(&latest_id), "latest"));
    assert!(!state.dismiss_pending());
}

#[test]
fn handed_off_text_is_visible_to_main_and_dismissal_clears_it() {
    let mut state = SelectionState::new();
    let candidate = new_candidate("selection", true, false, SelectionSource::Service).unwrap();
    let id = candidate.id.clone();
    state.offer(candidate, || {});

    let cancelled = Cell::new(false);
    assert!(state.handoff(&id, || cancelled.set(true)));
    assert!(cancelled.get());
    assert!(state.in_main());
    assert!(state.snapshot(SelectionTarget::Panel).is_none());
    assert_eq!(
        state.snapshot(SelectionTarget::Main).unwrap().text,
        "selection"
    );
    assert!(!state.accepts_translation(Some(&id), "selection"));
    let dismissed = state.dismiss(|| {});
    assert!(dismissed.current == Some(SelectionTarget::Main));
    assert!(state.snapshot(SelectionTarget::Main).is_none());
}

#[test]
fn oversized_selection_keeps_only_the_error_card() {
    let mut state = SelectionState::new();
    let text = "选".repeat(MAX_SELECTION_BYTES / "选".len() + 1);
    let candidate = new_candidate(&text, false, false, SelectionSource::Mouse).unwrap();
    let id = candidate.id.clone();
    state.offer(candidate, || {});

    let shown = state.snapshot(SelectionTarget::Panel).unwrap();
    assert!(shown.text.is_empty());
    assert!(shown.too_long);
    assert!(state.can_present(&id, true));
    assert!(!state.set_pinned(&id, true));
    assert!(!state.handoff(&id, || panic!("oversized selection handed off")));
    assert!(!state.accepts_translation(Some(&id), ""));
}

#[test]
fn unusable_selection_text_does_not_create_a_candidate() {
    assert!(new_candidate("  \n", false, false, SelectionSource::Mouse).is_none());
    assert!(new_candidate("a\0b", false, false, SelectionSource::Mouse).is_none());
    let exact_limit = "x".repeat(MAX_SELECTION_BYTES);
    let candidate = new_candidate(&exact_limit, false, false, SelectionSource::Mouse).unwrap();
    assert_eq!(candidate.text, exact_limit);
}

#[test]
fn every_source_rejects_nontext_before_checking_size() {
    for source in [
        SelectionSource::Mouse,
        SelectionSource::Keyboard,
        SelectionSource::Service,
    ] {
        for text in [
            "",
            " \n\t",
            "\u{200b}\u{feff}",
            "\u{fffc}",
            "🐱★！？",
            "\u{1}\u{2}",
        ] {
            assert!(new_candidate(text, false, false, source).is_none());
        }
        for text in [
            " ".repeat(MAX_SELECTION_BYTES + 1),
            "\u{fffc}".repeat(MAX_SELECTION_BYTES),
            "★".repeat(MAX_SELECTION_BYTES),
        ] {
            assert!(new_candidate(&text, false, false, source).is_none());
            assert!(new_candidate(&text, false, true, source).is_none());
        }
        for text in [
            "Hello",
            "连接超时",
            "こんにちは",
            "مرحبا",
            "123",
            "text 🐱\nnext",
        ] {
            assert_eq!(
                new_candidate(text, false, false, source).unwrap().text,
                text
            );
        }
    }
}

#[test]
fn rejected_content_does_not_replace_a_pinned_selection_or_pending_offer() {
    let mut state = SelectionState::new();
    let pinned = new_candidate("pinned", true, false, SelectionSource::Mouse).unwrap();
    let id = pinned.id.clone();
    state.offer(pinned, || {});
    state.set_pinned(&id, true);
    let pending = new_candidate("pending", false, false, SelectionSource::Mouse).unwrap();
    let pending_id = pending.id.clone();
    state.offer(pending, || {});
    if let Some(candidate) = new_candidate("\u{fffc}", false, false, SelectionSource::Mouse) {
        state.offer(candidate, || {
            panic!("invalid input cancelled a translation")
        });
    }
    assert!(state.panel_has(&id));
    assert!(state.pending_has(&pending_id));
    assert!(state.accepts_translation(Some(&id), "pinned"));
}
