use std::sync::atomic::{AtomicBool, Ordering};

use serde_json::Value;

use crate::error::{AppError, AppResult, CustomErrorCode};

const MAX_BYTES: usize = 32 * 1024 * 1024;
const MAX_WEIGHT: usize = 64 * 1024 * 1024;
const TOKEN_WEIGHT: usize = 128;

pub(super) fn parse(bytes: &[u8], cancel: &AtomicBool) -> AppResult<Value> {
    // A byte starts at most one token. Standalone records below this bound
    // cannot exhaust the budget; a replay sharing a budget still needs exact weights.
    if bytes.len() <= MAX_BYTES.min(MAX_WEIGHT / (1 + TOKEN_WEIGHT)) {
        if cancel.load(Ordering::Acquire) {
            return Err(AppError::custom(CustomErrorCode::AgentSessionCancelled));
        }
        return decode(bytes);
    }
    let mut budget = MAX_WEIGHT;
    parse_budgeted(bytes, cancel, &mut budget)
}

pub(super) fn parse_budgeted(
    bytes: &[u8],
    cancel: &AtomicBool,
    budget: &mut usize,
) -> AppResult<Value> {
    if bytes.len() > MAX_BYTES {
        return Err(AppError::custom(CustomErrorCode::AgentSessionLimit));
    }
    // Bound serde's tree allocation before decoding. Tiny scalar arrays can
    // consume much more memory than their serialized input size.
    let mut quoted = false;
    let mut escaped = false;
    let mut token = false;
    let mut weight = bytes.len();
    for (index, byte) in bytes.iter().copied().enumerate() {
        if index % 65_536 == 0 && cancel.load(Ordering::Acquire) {
            return Err(AppError::custom(CustomErrorCode::AgentSessionCancelled));
        }
        if quoted {
            if escaped {
                escaped = false;
            } else if byte == b'\\' {
                escaped = true;
            } else if byte == b'"' {
                quoted = false;
            }
        } else if byte == b'"' {
            quoted = true;
            token = false;
            weight = weight.saturating_add(TOKEN_WEIGHT);
        } else if matches!(byte, b'[' | b'{') {
            token = false;
            weight = weight.saturating_add(TOKEN_WEIGHT);
        } else if byte.is_ascii_whitespace() || matches!(byte, b',' | b':' | b']' | b'}') {
            token = false;
        } else if !token {
            token = true;
            weight = weight.saturating_add(TOKEN_WEIGHT);
        }
        if weight > MAX_WEIGHT || weight > *budget {
            return Err(AppError::custom(CustomErrorCode::AgentSessionLimit));
        }
    }
    *budget -= weight;
    decode(bytes)
}

fn decode(bytes: &[u8]) -> AppResult<Value> {
    serde_json::from_slice(bytes).map_err(|_| AppError::custom(CustomErrorCode::AgentSessionFormat))
}
