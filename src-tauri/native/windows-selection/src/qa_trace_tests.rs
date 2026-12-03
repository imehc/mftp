use super::*;

#[test]
fn enabled_trace_stops_at_the_worker_budget() {
    static EVENTS: AtomicUsize = AtomicUsize::new(0);
    let trace = QaTrace::new(Some(|_, _| {
        EVENTS.fetch_add(1, Ordering::Relaxed);
    }));

    assert!(trace.enabled());
    for _ in 0..MAX_EVENTS + 10 {
        trace.record(0, QaStage::MouseDownSampled);
    }

    assert_eq!(EVENTS.load(Ordering::Relaxed), MAX_EVENTS);
}
