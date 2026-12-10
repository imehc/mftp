use super::contains_point;

#[test]
fn mouse_must_touch_the_selected_text_including_boundary_jitter() {
    let rect = [100., 200., 80., 20.];
    assert!(contains_point(rect, (130, 210)));
    assert!(contains_point(rect, (98, 200)));
    assert!(!contains_point(rect, (40, 210)));
    assert!(!contains_point(rect, (130, 250)));
    assert!(contains_point([-200., -100., 80., 20.], (-150, -90)));
}

#[test]
fn empty_or_invalid_geometry_is_not_evidence_of_text_selection() {
    assert!(!contains_point([0., 0., 0., 20.], (0, 0)));
    assert!(!contains_point([0., 0., 20., -1.], (0, 0)));
    assert!(!contains_point([f64::NAN, 0., 20., 20.], (0, 0)));
    assert!(!contains_point([0., 0., f64::INFINITY, 20.], (0, 0)));
}
