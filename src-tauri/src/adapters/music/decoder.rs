use crate::error::{AppError, AppResult};
use std::io::ErrorKind;
use symphonia::{
    core::{
        audio::SampleBuffer,
        codecs::{Decoder, DecoderOptions, CODEC_TYPE_NULL},
        errors::{Error as SymphoniaError, SeekErrorKind},
        formats::{FormatOptions, FormatReader, SeekMode, SeekTo},
        io::{MediaSource, MediaSourceStream},
        meta::MetadataOptions,
        probe::Hint,
        units::Time,
    },
    default::{get_codecs, get_probe},
};

/// Result of seeking the Symphonia demuxer/decoder directly.
pub(super) enum SeekOutcome {
    /// Seek landed at the given timestamp in seconds.
    Position(f64),
    /// Seek target reached or exceeded the end of the audio stream.
    EndOfStream,
}

/// Direct Symphonia decoder wrapper that avoids rodio 0.21's `SymphoniaDecoder`
/// fMP4 bug where `mdhd.duration == 0` becomes `total_duration = Some(0s)` and
/// silently clamps every `try_seek()` back to `0:00`.
pub(super) struct AudioDecoder {
    format: Box<dyn FormatReader>,
    codec: Box<dyn Decoder>,
    track_id: u32,
    channels: u16,
    sample_rate: u32,
    time_base: Option<symphonia::core::units::TimeBase>,
    total_duration: Option<f64>,
    buffer: Vec<f32>,
    cursor: usize,
    /// Interleaved samples to discard after a coarse/keyframe seek so audio
    /// starts accurately at the requested timestamp.
    skip_samples: usize,
}

impl AudioDecoder {
    pub(super) fn open<S: MediaSource + 'static>(source: S) -> AppResult<Self> {
        let mss = MediaSourceStream::new(Box::new(source), Default::default());
        let mut hint = Hint::new();
        hint.with_extension("m4a");
        let probed = get_probe()
            .format(
                &hint,
                mss,
                &FormatOptions {
                    enable_gapless: true,
                    ..Default::default()
                },
                &MetadataOptions::default(),
            )
            .map_err(decode_error)?;
        let format = probed.format;
        let track = format
            .default_track()
            .or_else(|| {
                format
                    .tracks()
                    .iter()
                    .find(|t| t.codec_params.codec != CODEC_TYPE_NULL)
            })
            .ok_or_else(|| AppError::external("music:player", "No supported audio track found"))?;
        let track_id = track.id;
        let params = track.codec_params.clone();
        let time_base = params.time_base;
        // Fragmented MP4 (Bilibili DASH m4s) sets mdhd.duration = 0, so
        // symphonia-format-isomp4 exposes n_frames = Some(0). Treat 0 as unknown
        // rather than a 0-second stream.
        let total_duration = params
            .n_frames
            .filter(|frames| *frames > 0)
            .and_then(|frames| time_base.map(|tb| tb.calc_time(frames)))
            .map(|t| t.seconds as f64 + t.frac)
            .filter(|d| d.is_finite() && *d > 0.0);

        let codec = get_codecs()
            .make(&params, &DecoderOptions::default())
            .map_err(decode_error)?;

        let mut this = Self {
            format,
            codec,
            track_id,
            channels: params.channels.map(|c| c.count() as u16).unwrap_or(0),
            sample_rate: params.sample_rate.unwrap_or(0),
            time_base,
            total_duration,
            buffer: Vec::new(),
            cursor: 0,
            skip_samples: 0,
        };

        // Prime channel count and sample rate from the first decoded packet if
        // container headers left them unspecified (common in AAC streams).
        if this.channels == 0 || this.sample_rate == 0 {
            let _ = this.decode_next_packet()?;
        }
        if this.channels == 0 || this.sample_rate == 0 {
            return Err(AppError::external("music:player", "Invalid audio format"));
        }
        Ok(this)
    }

    pub(super) fn channels(&self) -> u16 {
        self.channels
    }

    pub(super) fn sample_rate(&self) -> u32 {
        self.sample_rate
    }

    pub(super) fn total_duration(&self) -> Option<f64> {
        self.total_duration
    }

    pub(super) fn seek(&mut self, target_secs: f64) -> AppResult<SeekOutcome> {
        let clamped = target_secs.max(0.0);
        let target = if let Some(dur) = self.total_duration {
            clamped.min(dur)
        } else {
            clamped
        };
        let seconds = target.trunc() as u64;
        let frac = (target - target.trunc()).clamp(0.0, 0.999_999);
        match self.format.seek(
            SeekMode::Accurate,
            SeekTo::Time {
                time: Time::new(seconds, frac),
                track_id: Some(self.track_id),
            },
        ) {
            Ok(seeked) => {
                self.codec.reset();
                self.buffer.clear();
                self.cursor = 0;
                // Symphonia may seek to the nearest preceding sync sample; drop
                // the delta frames so playback begins at required_ts.
                let delta_ts = seeked.required_ts.saturating_sub(seeked.actual_ts);
                let skip_frames = if let Some(tb) = self.time_base {
                    let delta = tb.calc_time(delta_ts);
                    ((delta.seconds as f64 + delta.frac) * f64::from(self.sample_rate)).round()
                        as usize
                } else {
                    delta_ts as usize
                };
                self.skip_samples = skip_frames.saturating_mul(usize::from(self.channels));
                let landed = if let Some(tb) = self.time_base {
                    let t = tb.calc_time(seeked.required_ts);
                    t.seconds as f64 + t.frac
                } else {
                    target
                };
                Ok(SeekOutcome::Position(landed))
            }
            Err(SymphoniaError::SeekError(SeekErrorKind::OutOfRange)) => {
                self.buffer.clear();
                self.cursor = 0;
                self.skip_samples = 0;
                Ok(SeekOutcome::EndOfStream)
            }
            Err(SymphoniaError::IoError(err)) if err.kind() == ErrorKind::UnexpectedEof => {
                self.buffer.clear();
                self.cursor = 0;
                self.skip_samples = 0;
                Ok(SeekOutcome::EndOfStream)
            }
            Err(err) => Err(decode_error(err)),
        }
    }

    /// Reads up to `max_samples` interleaved f32 samples; returns empty at EOF.
    pub(super) fn read_samples(&mut self, max_samples: usize) -> AppResult<Vec<f32>> {
        let mut out = Vec::with_capacity(max_samples);
        while out.len() < max_samples {
            if self.cursor >= self.buffer.len() && !self.decode_next_packet()? {
                break;
            }
            if self.skip_samples > 0 {
                let avail = self.buffer.len().saturating_sub(self.cursor);
                let drop = avail.min(self.skip_samples);
                self.cursor += drop;
                self.skip_samples -= drop;
                continue;
            }
            let remaining = max_samples - out.len();
            let avail = self.buffer.len().saturating_sub(self.cursor);
            let take = remaining.min(avail);
            out.extend_from_slice(&self.buffer[self.cursor..self.cursor + take]);
            self.cursor += take;
        }
        Ok(out)
    }

    fn decode_next_packet(&mut self) -> AppResult<bool> {
        loop {
            let packet = match self.format.next_packet() {
                Ok(packet) => packet,
                Err(SymphoniaError::IoError(err)) if err.kind() == ErrorKind::UnexpectedEof => {
                    return Ok(false);
                }
                Err(SymphoniaError::ResetRequired) => {
                    self.codec.reset();
                    continue;
                }
                Err(err) => return Err(decode_error(err)),
            };
            if packet.track_id() != self.track_id {
                continue;
            }
            match self.codec.decode(&packet) {
                Ok(decoded) => {
                    let spec = *decoded.spec();
                    if self.channels == 0 {
                        self.channels = spec.channels.count() as u16;
                    }
                    if self.sample_rate == 0 {
                        self.sample_rate = spec.rate;
                    }
                    if decoded.frames() == 0 {
                        continue;
                    }
                    let mut sample_buf = SampleBuffer::<f32>::new(decoded.capacity() as u64, spec);
                    sample_buf.copy_interleaved_ref(decoded);
                    self.buffer.clear();
                    self.buffer.extend_from_slice(sample_buf.samples());
                    self.cursor = 0;
                    return Ok(true);
                }
                Err(SymphoniaError::DecodeError(_)) => {
                    // Skip occasional corrupt frames instead of aborting stream playback.
                    continue;
                }
                Err(SymphoniaError::IoError(err)) if err.kind() == ErrorKind::UnexpectedEof => {
                    return Ok(false);
                }
                Err(err) => return Err(decode_error(err)),
            }
        }
    }
}

fn decode_error(error: impl std::fmt::Display) -> AppError {
    AppError::external("music:player", format!("Audio decode failed: {error}"))
}

#[cfg(test)]
#[path = "decoder_tests.rs"]
mod tests;
