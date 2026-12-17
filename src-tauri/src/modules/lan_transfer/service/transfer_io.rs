use super::tasks::SharedTasks;
use crate::error::{AppError, CustomErrorCode};
use std::io::{Read, Write};
use std::sync::atomic::Ordering;
use std::time::{Duration, Instant};

const PROGRESS_FLUSH_INTERVAL: Duration = Duration::from_millis(80);
const PROGRESS_FLUSH_BYTES: u64 = 512 * 1024;

pub(super) fn copy_body(
    input: &mut impl Read,
    output: &mut impl Write,
    length: u64,
    tasks: &SharedTasks,
    task_id: &str,
) -> std::io::Result<()> {
    use std::io::{Error, ErrorKind};
    let mut sent = 0u64;
    let mut last_reported = 0u64;
    let mut last_flush = Instant::now();
    let cancel_flag = super::tasks::task_cancel_flag(tasks, task_id);
    let is_canceled = || {
        #[cfg(test)]
        {
            cancel_flag
                .as_ref()
                .is_some_and(|f| f.load(Ordering::Acquire))
                || super::tasks::task_is_canceled(tasks, task_id)
        }
        #[cfg(not(test))]
        {
            cancel_flag.as_ref().map_or_else(
                || super::tasks::task_is_canceled(tasks, task_id),
                |f| f.load(Ordering::Acquire),
            )
        }
    };
    let mut buffer = [0u8; 64 * 1024];
    loop {
        if is_canceled() {
            if sent > last_reported {
                super::tasks::update_task_progress(tasks, task_id, sent);
            }
            // Interrupted is retried by IO consumers; cancellation must be terminal.
            return Err(Error::other(AppError::custom(
                CustomErrorCode::LanTransferCancelled,
            )));
        }
        if sent == length {
            if sent > last_reported {
                super::tasks::update_task_progress(tasks, task_id, sent);
            }
            return Ok(());
        }
        let want = (length - sent).min(buffer.len() as u64) as usize;
        let count = match input.read(&mut buffer[..want]) {
            Err(error) if error.kind() == ErrorKind::Interrupted => continue,
            Err(error) => {
                if sent > last_reported {
                    super::tasks::update_task_progress(tasks, task_id, sent);
                }
                return Err(error);
            }
            Ok(count) => count,
        };
        if count == 0 {
            if sent > last_reported {
                super::tasks::update_task_progress(tasks, task_id, sent);
            }
            return Err(Error::new(
                ErrorKind::UnexpectedEof,
                "Transfer source ended before Content-Length",
            ));
        }
        let mut written = 0;
        while written < count {
            if is_canceled() {
                if sent > last_reported {
                    super::tasks::update_task_progress(tasks, task_id, sent);
                }
                return Err(Error::other(AppError::custom(
                    CustomErrorCode::LanTransferCancelled,
                )));
            }
            match output.write(&buffer[written..count]) {
                Ok(0) => {
                    if sent > last_reported {
                        super::tasks::update_task_progress(tasks, task_id, sent);
                    }
                    return Err(Error::new(
                        ErrorKind::WriteZero,
                        "Transfer destination made no write progress",
                    ));
                }
                Ok(count) => {
                    written += count;
                    sent += count as u64;
                    // Flush progress on first bytes (so observers/tests see live progress immediately),
                    // on completion, or when time/byte throttle thresholds are reached.
                    if last_reported == 0
                        || sent == length
                        || sent.saturating_sub(last_reported) >= PROGRESS_FLUSH_BYTES
                        || last_flush.elapsed() >= PROGRESS_FLUSH_INTERVAL
                    {
                        super::tasks::update_task_progress(tasks, task_id, sent);
                        last_reported = sent;
                        last_flush = Instant::now();
                    }
                }
                Err(error) if error.kind() == ErrorKind::Interrupted => continue,
                Err(error) => {
                    if sent > last_reported {
                        super::tasks::update_task_progress(tasks, task_id, sent);
                    }
                    return Err(error);
                }
            }
        }
    }
}
