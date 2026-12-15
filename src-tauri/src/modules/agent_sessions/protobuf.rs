//! A borrowed wire reader. Only schema-selected fields are decoded as messages.
use std::sync::atomic::{AtomicBool, Ordering};

use crate::error::{AppError, AppResult, CustomErrorCode};

pub(super) const MAX_BYTES: usize = 64 * 1024 * 1024;

fn invalid() -> AppError {
    AppError::custom(CustomErrorCode::AgentSessionFormat)
}

fn take<'a>(input: &mut &'a [u8], len: usize) -> AppResult<&'a [u8]> {
    let (bytes, rest) = input.split_at_checked(len).ok_or_else(invalid)?;
    *input = rest;
    Ok(bytes)
}

fn varint(input: &mut &[u8]) -> AppResult<u64> {
    let mut value = 0;
    for shift in (0..64).step_by(7) {
        let byte = take(input, 1)?[0];
        if shift == 63 && byte > 1 {
            return Err(invalid());
        }
        value |= u64::from(byte & 127) << shift;
        if byte < 128 {
            return Ok(value);
        }
    }
    Err(invalid())
}

enum Field<'a> {
    Int(u64),
    Bytes(&'a [u8]),
}

pub(super) struct Message<'a> {
    fields: Vec<(u32, Field<'a>)>,
    depth: u8,
    cancel: &'a AtomicBool,
}

impl<'a> Message<'a> {
    pub fn parse(data: &'a [u8], cancel: &'a AtomicBool) -> AppResult<Self> {
        Self::decode(data, 0, cancel)
    }

    fn decode(mut input: &'a [u8], depth: u8, cancel: &'a AtomicBool) -> AppResult<Self> {
        if depth > 12 || input.len() > MAX_BYTES {
            return Err(AppError::custom(CustomErrorCode::AgentSessionLimit));
        }
        let mut fields = Vec::new();
        let mut count = 0;
        while !input.is_empty() {
            if count % 1024 == 0 && cancel.load(Ordering::Acquire) {
                return Err(AppError::custom(CustomErrorCode::AgentSessionCancelled));
            }
            count += 1;
            if count > 200_000 {
                return Err(AppError::custom(CustomErrorCode::AgentSessionLimit));
            }
            let key = u32::try_from(varint(&mut input)?).map_err(|_| invalid())?;
            let tag = key >> 3;
            if tag == 0 {
                return Err(invalid());
            }
            match key & 7 {
                0 => fields.push((tag, Field::Int(varint(&mut input)?))),
                1 => {
                    take(&mut input, 8)?;
                }
                2 => {
                    let len = usize::try_from(varint(&mut input)?).map_err(|_| invalid())?;
                    fields.push((tag, Field::Bytes(take(&mut input, len)?)));
                }
                5 => {
                    take(&mut input, 4)?;
                }
                _ => return Err(invalid()),
            }
        }
        Ok(Self {
            fields,
            depth,
            cancel,
        })
    }

    pub fn int(&self, tag: u32) -> Option<u64> {
        self.fields
            .iter()
            .rev()
            .find_map(|(key, field)| match field {
                Field::Int(n) if *key == tag => Some(*n),
                _ => None,
            })
    }

    pub fn values(&self, tag: u32) -> impl DoubleEndedIterator<Item = &'a [u8]> + '_ {
        self.fields
            .iter()
            .filter_map(move |(key, field)| match field {
                Field::Bytes(data) if *key == tag => Some(*data),
                _ => None,
            })
    }

    pub fn text(&self, tag: u32) -> Option<&'a str> {
        self.values(tag)
            .next_back()
            .and_then(|b| std::str::from_utf8(b).ok())
            .filter(|s| !s.trim().is_empty())
    }

    pub fn child(&self, tag: u32) -> AppResult<Self> {
        Self::decode(
            self.values(tag).next_back().unwrap_or_default(),
            self.depth + 1,
            self.cancel,
        )
    }

    pub fn children(&self, tag: u32) -> impl Iterator<Item = AppResult<Self>> + '_ {
        self.values(tag)
            .map(|data| Self::decode(data, self.depth + 1, self.cancel))
    }
}
