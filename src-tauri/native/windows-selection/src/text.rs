#[derive(Debug, PartialEq, Eq)]
pub(super) enum Text {
    Value(String),
    Oversized,
}

pub(super) fn selected_range(success: bool, start: u32, end: u32) -> bool {
    success && start < end && end != u32::MAX
}

pub(super) fn clipboard_is_text(unicode: bool, objects: bool) -> bool {
    unicode && !objects
}

pub(super) fn decode(units: &[u16], limit: usize) -> Option<Text> {
    if units.contains(&0) {
        return None;
    }
    // A bounded UIA/clipboard read may end between a surrogate pair.
    let complete =
        if units.len() > limit && units.last().is_some_and(|u| (0xd800..=0xdbff).contains(u)) {
            &units[..units.len() - 1]
        } else {
            units
        };
    let text = String::from_utf16(complete).ok()?;
    if !text.chars().any(char::is_alphanumeric) {
        return None;
    }
    Some(if units.len() > limit || text.len() > limit {
        Text::Oversized
    } else {
        Text::Value(text)
    })
}

#[cfg(test)]
#[path = "text_tests.rs"]
mod tests;
