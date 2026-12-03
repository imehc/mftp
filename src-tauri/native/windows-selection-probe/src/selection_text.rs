pub const SELECTION_LIMIT_BYTES: usize = 32 * 1024;

pub fn normalize(raw: &str) -> Option<&str> {
    let text = raw.trim();
    if text.is_empty() || text.len() > SELECTION_LIMIT_BYTES {
        return None;
    }
    if text.contains('\0') {
        return None;
    }
    Some(text)
}

#[cfg(test)]
#[path = "selection_text_tests.rs"]
mod tests;
