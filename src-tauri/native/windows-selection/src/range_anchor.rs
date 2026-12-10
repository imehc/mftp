#[cfg(windows)]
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

#[cfg(windows)]
struct Rectangles(*mut SAFEARRAY);
#[cfg(windows)]
impl Drop for Rectangles {
    fn drop(&mut self) {
        let _ = unsafe { SafeArrayDestroy(self.0) };
    }
}

/// Keyboard selection can be on a different monitor from the mouse. UIA supplies screen pixels.
#[cfg(windows)]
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

fn contains_point(rect: [f64; 4], point: (i32, i32)) -> bool {
    let [x, y, width, height] = rect;
    let (px, py) = (f64::from(point.0), f64::from(point.1));
    rect.iter().all(|value| value.is_finite())
        && width > 0.
        && height > 0.
        && px >= x - 3.
        && px <= x + width + 3.
        && py >= y - 3.
        && py <= y + height + 3.
}

#[cfg(windows)]
pub(super) fn contains(range: &IUIAutomationTextRange, point: (i32, i32)) -> bool {
    let read = || -> Option<bool> {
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
            let count = last.checked_sub(first)?.checked_add(1)?;
            // Bound provider reads; unverified geometry must not revive an old selection.
            if count <= 0 || count % 4 != 0 || count > 4096 {
                return None;
            }
            for start in (first..=last).step_by(4) {
                let mut rect = [0f64; 4];
                for (i, coordinate) in rect.iter_mut().enumerate() {
                    let index = start + i as i32;
                    SafeArrayGetElement(rects.0, &index, std::ptr::from_mut(coordinate).cast())
                        .ok()?;
                }
                if contains_point(rect, point) {
                    return Some(true);
                }
            }
            Some(false)
        }
    };
    read().unwrap_or(false)
}

#[cfg(test)]
#[path = "range_anchor_tests.rs"]
mod tests;
