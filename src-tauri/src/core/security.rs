/// Constant-time byte-slice comparison for confirmation codes and session/recovery tokens.
/// Avoids short-circuiting on mismatched bytes or lengths.
pub(crate) fn constant_time_eq(left: &[u8], right: &[u8]) -> bool {
    let mut diff = left.len() ^ right.len();
    let max_len = left.len().max(right.len());
    for index in 0..max_len {
        let a = left.get(index).copied().unwrap_or(0);
        let b = right.get(index).copied().unwrap_or(0);
        diff |= usize::from(a ^ b);
    }
    std::hint::black_box(diff) == 0
}

/// Constant-time comparison for optional string secrets (e.g., room codes that may be absent).
pub(crate) fn constant_time_opt_eq(left: Option<&str>, right: Option<&str>) -> bool {
    match (left, right) {
        (Some(a), Some(b)) => constant_time_eq(a.as_bytes(), b.as_bytes()),
        (None, None) => true,
        _ => false,
    }
}

#[cfg(test)]
#[path = "security_tests.rs"]
mod tests;
