use super::super::{remote_ops::remote_file_size, types::Manager};
use super::*;
use crate::error::CustomErrorCode;
use parking_lot::Mutex;
use std::cell::Cell;
use std::sync::{mpsc, Arc};
use std::time::Duration;

fn disconnected() -> AppError {
    AppError::external("ssh:disconnected", "test transport failure").with_arg("sourceCode", -7)
}

#[test]
fn connection_failure_is_not_reauthenticated_or_replayed() {
    let connections = Cell::new(0);
    let result = run_transfer(
        None,
        || {
            connections.set(connections.get() + 1);
            Err::<(), _>(disconnected())
        },
        |_| panic!("must not write"),
        |_| panic!("no connection to invalidate"),
    );
    assert_eq!(result.unwrap_err(), disconnected());
    assert_eq!(connections.get(), 1);
}

#[test]
fn remote_failure_invalidates_only_after_releasing_io_and_never_replays() {
    let lock = Mutex::new(());
    let attempts = Cell::new(0);
    let invalidations = Cell::new(0);
    let result = run_transfer(
        None,
        || Ok(&lock),
        |connection| {
            let _guard = connection.lock();
            attempts.set(attempts.get() + 1);
            Err(AttemptError::remote(disconnected()))
        },
        |connection| {
            assert!(connection.try_lock().is_some());
            invalidations.set(invalidations.get() + 1);
        },
    );
    assert_eq!(result.unwrap_err(), disconnected());
    assert_eq!(attempts.get(), 1);
    assert_eq!(invalidations.get(), 1);
}

#[test]
fn local_errors_do_not_invalidate_or_retry() {
    let attempts = Cell::new(0);
    let error = AppError::external("io:timed_out", "local disk failure");
    let result = run_transfer(
        None,
        || Ok(()),
        |_| {
            attempts.set(attempts.get() + 1);
            Err(AttemptError::local(error.clone()))
        },
        |_| panic!("must not invalidate"),
    );
    assert_eq!(result.unwrap_err(), error);
    assert_eq!(attempts.get(), 1);
}

struct Connection {
    lock: Arc<Mutex<()>>,
    dropped: mpsc::Sender<()>,
}
impl Drop for Connection {
    fn drop(&mut self) {
        self.dropped.send(()).unwrap();
    }
}

#[test]
fn paused_attempt_releases_connection_before_waiting_and_resume_reopens_it() {
    for cancel in [false, true] {
        let manager = Arc::new(Manager::new(
            std::env::temp_dir().join(format!("mftp-pause-{}.json", uuid::Uuid::new_v4())),
        ));
        let transfer = manager.transfer_guard(Some("task")).unwrap();
        let lock = Arc::new(Mutex::new(()));
        let (dropped_tx, dropped_rx) = mpsc::channel();
        let (finished_tx, finished_rx) = mpsc::channel();
        let worker_manager = manager.clone();
        let worker_lock = lock.clone();
        let worker = std::thread::spawn(move || {
            let mut attempts = 0;
            let result = run_transfer(
                Some(&transfer),
                || {
                    Ok(Connection {
                        lock: worker_lock.clone(),
                        dropped: dropped_tx.clone(),
                    })
                },
                |connection| {
                    let _guard = connection.lock.lock();
                    attempts += 1;
                    if attempts == 1 {
                        worker_manager.pause_transfer("task").unwrap();
                        super::super::transfer_io::copy_download(
                            &mut std::io::Cursor::new(b"data"),
                            &mut Vec::new(),
                            Some(&transfer),
                            |_| {},
                            || {},
                        )
                    } else {
                        Ok(TransferIoOutcome::Complete)
                    }
                },
                |_| panic!("pause must not invalidate"),
            );
            finished_tx.send((attempts, result)).unwrap();
        });
        dropped_rx.recv_timeout(Duration::from_secs(2)).unwrap();
        assert!(lock.try_lock().is_some());
        assert!(finished_rx.try_recv().is_err());
        if cancel {
            manager.cancel_transfer("task");
        } else {
            manager.resume_transfer("task").unwrap();
        }
        let (attempts, result) = finished_rx.recv_timeout(Duration::from_secs(2)).unwrap();
        worker.join().unwrap();
        assert_eq!(attempts, if cancel { 1 } else { 2 });
        if cancel {
            assert_eq!(
                result.unwrap_err(),
                AppError::custom(CustomErrorCode::SftpTransferCancelled)
            );
        } else {
            result.unwrap();
        }
    }
}

#[test]
fn only_numeric_missing_file_errors_authorize_creating_an_upload_target() {
    for code in [2, 10] {
        assert_eq!(
            remote_file_size(Err(ssh2::Error::from_errno(ssh2::ErrorCode::SFTP(code)))).unwrap(),
            None
        );
    }
    for code in [3, 4, 7, 8] {
        let error = ssh2::Error::from_errno(ssh2::ErrorCode::SFTP(code));
        let expected = AppError::from_ssh(&error);
        assert_eq!(remote_file_size(Err(error)).unwrap_err(), expected);
    }
}

#[test]
fn missing_stat_size_is_not_treated_as_an_absent_upload_target() {
    let stat = ssh2::FileStat {
        size: None,
        uid: None,
        gid: None,
        perm: None,
        atime: None,
        mtime: None,
    };
    let error = remote_file_size(Ok(stat)).unwrap_err();
    assert_eq!(error.kind, crate::error::AppErrorKind::External);
    assert_eq!(error.code, "ssh:invalid_response");
    assert!(!AttemptError::remote(error).reconnect());
}
