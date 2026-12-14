use super::super::invalid;
use crate::error::AppResult;
use std::collections::BTreeMap;

const TABLE: [usize; 64] = [
    46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35, 27, 43, 5, 49, 33, 9, 42, 19, 29,
    28, 14, 39, 12, 38, 41, 13, 37, 48, 7, 16, 24, 55, 40, 61, 26, 17, 0, 1, 60, 51, 30, 4, 22, 25,
    54, 21, 56, 59, 6, 63, 57, 62, 11, 36, 20, 34, 44, 52,
];

pub(super) fn mixin(img: &str, sub: &str) -> AppResult<String> {
    let key = [img, sub]
        .iter()
        .map(|s| {
            s.rsplit('/')
                .next()
                .unwrap_or("")
                .split('.')
                .next()
                .unwrap_or("")
        })
        .collect::<String>();
    if key.len() != 64 || !key.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(invalid());
    }
    Ok(TABLE
        .iter()
        .take(32)
        .map(|i| char::from(key.as_bytes()[*i]))
        .collect())
}

pub(super) fn sign(
    params: Vec<(&str, String)>,
    key: &str,
    timestamp: i64,
) -> BTreeMap<String, String> {
    let mut params: BTreeMap<String, String> = params
        .into_iter()
        .map(|(k, v)| {
            (
                k.into(),
                v.chars().filter(|c| !"!'()*".contains(*c)).collect(),
            )
        })
        .collect();
    params.insert("wts".into(), timestamp.to_string());
    let query = params
        .iter()
        .map(|(k, v)| format!("{}={}", encode(k), encode(v)))
        .collect::<Vec<_>>()
        .join("&");
    params.insert(
        "w_rid".into(),
        format!("{:x}", md5::compute(format!("{query}{key}"))),
    );
    params
}

fn encode(value: &str) -> String {
    let mut out = String::new();
    for byte in value.bytes() {
        if byte.is_ascii_alphanumeric() || b"-_.~".contains(&byte) {
            out.push(char::from(byte));
        } else {
            out.push_str(&format!("%{byte:02X}"));
        }
    }
    out
}

#[cfg(test)]
#[path = "wbi_tests.rs"]
mod tests;
