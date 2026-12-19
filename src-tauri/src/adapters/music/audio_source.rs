use super::range_reader::RangeReader;
use rodio::Source;
use std::{
    fs::File,
    io::{self, BufReader, Read, Seek, SeekFrom},
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc,
    },
    time::Duration,
};
use symphonia::core::io::MediaSource;

pub(super) enum AudioSource {
    Remote(RangeReader),
    Local {
        reader: BufReader<File>,
        length: u64,
    },
}

impl AudioSource {
    fn length(&self) -> u64 {
        match self {
            Self::Remote(reader) => reader.length(),
            Self::Local { length, .. } => *length,
        }
    }
}

impl Read for AudioSource {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        match self {
            Self::Remote(reader) => reader.read(buf),
            Self::Local { reader, .. } => reader.read(buf),
        }
    }
}

impl Seek for AudioSource {
    fn seek(&mut self, pos: SeekFrom) -> io::Result<u64> {
        match self {
            Self::Remote(reader) => reader.seek(pos),
            Self::Local { reader, .. } => reader.seek(pos),
        }
    }
}

impl MediaSource for AudioSource {
    fn is_seekable(&self) -> bool {
        true
    }

    fn byte_len(&self) -> Option<u64> {
        Some(self.length())
    }
}

/// Audio callbacks only pull PCM already decoded on the worker thread.
/// The bound is eight quarter-second chunks, plus one 256 KiB compressed HTTP range.
pub(super) struct PcmChunk {
    pub(super) samples: std::vec::IntoIter<f32>,
    pub(super) channels: u16,
    pub(super) rate: u32,
    pub(super) consumed: Arc<AtomicU64>,
}

impl Iterator for PcmChunk {
    type Item = f32;
    fn next(&mut self) -> Option<f32> {
        let value = self.samples.next()?;
        self.consumed.fetch_add(1, Ordering::Relaxed);
        Some(value)
    }
    fn size_hint(&self) -> (usize, Option<usize>) {
        self.samples.size_hint()
    }
}

impl Source for PcmChunk {
    fn current_span_len(&self) -> Option<usize> {
        Some(self.samples.len())
    }
    fn channels(&self) -> u16 {
        self.channels
    }
    fn sample_rate(&self) -> u32 {
        self.rate
    }
    fn total_duration(&self) -> Option<Duration> {
        None
    }
}
