use windows::Win32::{
    System::{
        Com::SAFEARRAY,
        Ole::{
            SafeArrayDestroy, SafeArrayGetDim, SafeArrayGetElement, SafeArrayGetElemsize,
            SafeArrayGetLBound, SafeArrayGetUBound,
        },
    },
    UI::Accessibility::IUIAutomationTextRange,
};

struct Rectangles(*mut SAFEARRAY);
impl Drop for Rectangles {
    fn drop(&mut self) {
        let _ = unsafe { SafeArrayDestroy(self.0) };
    }
}

/// Keyboard selection can be on a different monitor from the mouse. UIA supplies screen pixels.
pub(super) fn bottom_left(range: &IUIAutomationTextRange) -> Option<(i32, i32)> {
    unsafe {
        let ptr = range.GetBoundingRectangles().ok()?;
        if ptr.is_null() {
            return None;
        }
        let rects = Rectangles(ptr);
        if SafeArrayGetDim(rects.0) != 1
            || SafeArrayGetElemsize(rects.0) as usize != size_of::<f64>()
        {
            return None;
        }
        let first = SafeArrayGetLBound(rects.0, 1).ok()?;
        let last = SafeArrayGetUBound(rects.0, 1).ok()?;
        if last.checked_sub(first)? < 3 {
            return None;
        }
        let mut rect = [0f64; 4];
        for (i, coord) in rect.iter_mut().enumerate() {
            let index = last - 3 + i as i32;
            SafeArrayGetElement(rects.0, &index, std::ptr::from_mut(coord).cast()).ok()?;
        }
        let [x, y, width, height] = rect;
        (rect.iter().all(|v| v.is_finite()) && width > 0. && height > 0.)
            .then_some((x.round() as i32, (y + height).round() as i32))
    }
}
