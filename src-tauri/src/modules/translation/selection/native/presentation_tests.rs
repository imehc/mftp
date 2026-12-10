use super::{after_exit_deadline, Icon, EXIT_TIMEOUT};
use crate::modules::translation::selection::{
    state::{new_candidate, SelectionState, SelectionTarget},
    SelectionSource,
};
use std::{cell::RefCell, time::Duration};

#[test]
fn an_unshown_frame_and_an_expanded_card_do_not_fade() {
    let mut icon = Icon::Hidden;
    assert!(icon.begin_exit().is_none());
    assert!(!icon.finish_exit("unshown"));
}

#[test]
fn dismissed_icon_has_no_candidate_to_expand_or_translate() {
    let mut state = SelectionState::new();
    let candidate = new_candidate("selected text", false, false, SelectionSource::Mouse).unwrap();
    let id = candidate.id.clone();
    state.offer(candidate, || {});
    let mut frame = Icon::Visible(id.clone());
    state.dismiss(|| {});
    let ticket = frame.begin_exit().unwrap();

    assert!(state.snapshot(SelectionTarget::Panel).is_none());
    assert!(!state.expand(&id));
    assert!(!state.accepts_translation(Some(&id), "selected text"));
    assert!(frame.finish_exit(&ticket));
    assert!(!frame.finish_exit(&ticket));
}

#[test]
fn result_and_pending_frames_require_their_own_exit_tickets() {
    let mut result = Icon::Visible("result".into());
    let mut pending = Icon::Visible("pending".into());
    let result_ticket = result.begin_exit().unwrap();
    let pending_ticket = pending.begin_exit().unwrap();
    assert!(!result.finish_exit(&pending_ticket));
    assert!(!pending.finish_exit(&result_ticket));
    assert!(pending.finish_exit(&pending_ticket));
    assert!(result.finish_exit(&result_ticket));
}

#[tokio::test(start_paused = true)]
async fn deadline_hides_an_exiting_icon_even_when_its_webview_never_replies() {
    let frame = RefCell::new(Icon::Visible("first".into()));
    let ticket = frame.borrow_mut().begin_exit().unwrap();
    let fallback = after_exit_deadline(|| assert!(frame.borrow_mut().finish_exit(&ticket)));
    tokio::pin!(fallback);
    assert!(
        tokio::time::timeout(EXIT_TIMEOUT - Duration::from_millis(1), &mut fallback)
            .await
            .is_err()
    );
    assert!(matches!(*frame.borrow(), Icon::Exiting(_)));
    fallback.await;
    assert!(matches!(*frame.borrow(), Icon::Hidden));
}

#[tokio::test(start_paused = true)]
async fn neither_late_ack_nor_deadline_can_hide_a_replacement() {
    let frame = RefCell::new(Icon::Visible("first".into()));
    let ticket = frame.borrow_mut().begin_exit().unwrap();
    let fallback = after_exit_deadline(|| assert!(!frame.borrow_mut().finish_exit(&ticket)));
    *frame.borrow_mut() = Icon::Hidden;
    assert!(!frame.borrow_mut().finish_exit(&ticket));
    *frame.borrow_mut() = Icon::Visible("second".into());
    assert!(!frame.borrow_mut().finish_exit(&ticket));
    let next_ticket = frame.borrow_mut().begin_exit().unwrap();
    fallback.await;
    assert!(frame.borrow_mut().finish_exit(&next_ticket));
}
