use super::operation_control::{current, NETWORK_TIMEOUT, POLL};
use super::types::TransferFlag;
use crate::error::{AppError, AppResult};
use parking_lot::{Condvar, Mutex};
use ssh2::Session;
use std::net::{Shutdown, TcpStream};
use std::ops::Deref;
use std::sync::{Arc, Weak};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

struct State {
    deadline: Option<Instant>,
    limit: Option<Instant>,
    connected_by: Instant,
    failure: Option<AppError>,
    socket: Option<TcpStream>,
    closed: bool,
}

struct Inner {
    state: Mutex<State>,
    changed: Condvar,
    transfer: Option<Weak<TransferFlag>>,
}

#[derive(Clone)]
pub(super) struct Transport(Arc<Inner>);

pub(super) struct Watchdog {
    pub(super) transport: Transport,
    worker: Option<JoinHandle<()>>,
}

impl Watchdog {
    pub(super) fn new() -> AppResult<Self> {
        let transport = Transport(Arc::new(Inner {
            state: Mutex::new(State {
                deadline: Some(Instant::now() + NETWORK_TIMEOUT),
                limit: None,
                connected_by: Instant::now() + NETWORK_TIMEOUT,
                failure: None,
                socket: None,
                closed: false,
            }),
            changed: Condvar::new(),
            transfer: current().as_ref().map(Arc::downgrade),
        }));
        let monitor = transport.clone();
        let worker = std::thread::Builder::new()
            .name("ssh-deadline".into())
            .spawn(move || {
                monitor.watch();
            })?;
        Ok(Self {
            transport,
            worker: Some(worker),
        })
    }
}

impl Drop for Watchdog {
    fn drop(&mut self) {
        self.transport.close();
        if let Some(worker) = self.worker.take() {
            let _ = worker.join();
        }
    }
}

impl Transport {
    pub(super) fn attach(&self, socket: &TcpStream) -> AppResult<()> {
        let socket = socket.try_clone()?;
        let mut state = self.0.state.lock();
        if let Some(error) = &state.failure {
            let _ = socket.shutdown(Shutdown::Both);
            return Err(error.clone());
        }
        state.socket = Some(socket);
        Ok(())
    }

    pub(super) fn check(&self) -> AppResult<()> {
        if let Some(flag) = self.0.transfer.as_ref().and_then(Weak::upgrade) {
            if let Some(error) = flag.error() {
                return Err(error);
            }
        }
        self.0.state.lock().failure.clone().map_or(Ok(()), Err)
    }

    pub(super) fn remaining(&self) -> Duration {
        self.0
            .state
            .lock()
            .deadline
            .map_or(NETWORK_TIMEOUT, |deadline| {
                deadline.saturating_duration_since(Instant::now())
            })
    }

    pub(super) fn idle(&self) {
        let mut state = self.0.state.lock();
        state.deadline = state.limit;
    }

    pub(super) fn io(&self) -> IoDeadline {
        let mut state = self.0.state.lock();
        state.deadline = Some(
            state
                .limit
                .map_or(Instant::now() + NETWORK_TIMEOUT, |limit| {
                    limit.min(Instant::now() + NETWORK_TIMEOUT)
                }),
        );
        drop(state);
        self.0.changed.notify_all();
        IoDeadline(self.clone())
    }

    pub(super) fn budget(&self, duration: Duration) -> Budget {
        self.until(Instant::now() + duration)
    }

    pub(super) fn setup(&self) -> Budget {
        let deadline = self.0.state.lock().connected_by;
        self.until(deadline)
    }

    fn until(&self, deadline: Instant) -> Budget {
        let mut state = self.0.state.lock();
        let old = state.limit;
        let limit = old.map_or(deadline, |old| old.min(deadline));
        state.limit = Some(limit);
        state.deadline = Some(limit);
        Budget {
            transport: self.clone(),
            previous: old,
        }
    }

    pub(super) fn close(&self) {
        let mut state = self.0.state.lock();
        state.closed = true;
        if let Some(socket) = state.socket.take() {
            let _ = socket.shutdown(Shutdown::Both);
        }
        self.0.changed.notify_all();
    }

    fn watch(&self) {
        loop {
            let owner = self.0.transfer.as_ref().and_then(Weak::upgrade);
            let task_error = owner
                .as_ref()
                .and_then(|flag| flag.control_deadline_error(Instant::now()));
            let mut state = self.0.state.lock();
            if state.closed {
                return;
            }
            let error = task_error.or_else(|| {
                state
                    .deadline
                    .filter(|deadline| Instant::now() >= *deadline)
                    .map(|_| {
                        AppError::external("ssh:timed_out", "SSH operation exceeded its deadline")
                    })
            });
            if let Some(error) = error {
                state.failure = Some(error.clone());
                if let Some(socket) = state.socket.take() {
                    // This handle is independent of libssh2's internal mutex.
                    let _ = socket.shutdown(Shutdown::Both);
                }
                state.deadline = None;
                drop(state);
                if let Some(flag) = owner {
                    {
                        let mut control = flag.control.lock();
                        if control.failure.is_none() {
                            control.failure = Some(error);
                        }
                        flag.control_changed.notify_all();
                    }
                    // Event listeners must never run under resource/control locks.
                    flag.publish();
                }
                return;
            }
            self.0.changed.wait_for(&mut state, POLL);
        }
    }
}

pub(super) struct Budget {
    transport: Transport,
    previous: Option<Instant>,
}
impl Drop for Budget {
    fn drop(&mut self) {
        let mut state = self.transport.0.state.lock();
        state.limit = self.previous;
        state.deadline = self.previous;
    }
}

pub(super) struct IoDeadline(Transport);

impl Drop for IoDeadline {
    fn drop(&mut self) {
        self.0.idle();
    }
}

pub(super) struct ManagedSession {
    session: Session,
    watchdog: Watchdog,
}

impl ManagedSession {
    pub(super) fn new(session: Session, watchdog: Watchdog) -> Self {
        watchdog.transport.idle();
        Self { session, watchdog }
    }

    pub(super) fn transport(&self) -> Transport {
        self.watchdog.transport.clone()
    }
}

impl Deref for ManagedSession {
    type Target = Session;
    fn deref(&self) -> &Session {
        &self.session
    }
}

impl Drop for ManagedSession {
    fn drop(&mut self) {
        // Close TCP before libssh2 destructors, which otherwise perform blocking IO.
        self.watchdog.transport.close();
    }
}
