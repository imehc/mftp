use super::{
    gesture::{Gesture, Gestures},
    qa_trace::{QaStage, QaTrace, Sink},
    reader::{self, pid, Text},
    select_all::hook::Hook as SelectAllHook,
};
use std::{
    io,
    sync::{
        atomic::{AtomicBool, AtomicU64, Ordering},
        mpsc, Arc,
    },
    thread::{self, JoinHandle},
    time::{Duration, Instant},
};
use windows::Win32::{
    Foundation::{HWND, POINT},
    UI::{Input::KeyboardAndMouse::*, WindowsAndMessaging::*},
};

#[derive(Clone)]
pub struct Ticket {
    generation: u64,
    deadline: Instant,
    live: Arc<Live>,
    hwnd: isize,
    pub(crate) pid: u32,
    pub point: (i32, i32),
    pub(crate) origin: (i32, i32),
    pub keyboard: bool,
}
struct Live {
    stopped: AtomicBool,
    generation: AtomicU64,
    trace: QaTrace,
}
impl Ticket {
    pub(crate) fn window(&self) -> HWND {
        HWND(self.hwnd as _)
    }
    pub fn current(&self) -> bool {
        Instant::now() <= self.deadline
            && !self.live.stopped.load(Ordering::Acquire)
            && self.generation == self.live.generation.load(Ordering::Acquire)
            && self.window() == unsafe { GetForegroundWindow() }
            && pid(self.window()) == self.pid
    }

    pub fn trace(&self, stage: QaStage) {
        self.live.trace.record(self.generation, stage);
    }
}
pub enum Event {
    Outside(Ticket),
    Selection {
        ticket: Ticket,
        text: String,
        oversized: bool,
    },
}
pub struct Capture {
    live: Arc<Live>,
    sampler: JoinHandle<()>,
    reader: JoinHandle<()>,
}
impl Capture {
    /// Initialize COM before reporting readiness. Optionally report status for isolated QA.
    pub fn start(
        owner: isize,
        limit: usize,
        emit: impl Fn(Event) + Send + Sync + 'static,
        trace: Option<Sink>,
    ) -> io::Result<Self> {
        if limit == 0 || limit >= i32::MAX as usize {
            return Err(io::Error::new(
                io::ErrorKind::InvalidInput,
                "Invalid selection byte limit",
            ));
        }
        let live = Arc::new(Live {
            stopped: AtomicBool::new(false),
            generation: AtomicU64::new(0),
            trace: QaTrace::new(trace),
        });
        let emit = Arc::new(emit);
        let (tx, rx) = mpsc::sync_channel::<()>(1);
        let latest = Arc::new(std::sync::Mutex::new(None::<Ticket>));
        let (ready, init) = mpsc::sync_channel(1);
        let reader = thread::Builder::new().name("selection-uia".into()).spawn({
            let emit = emit.clone();
            let latest = latest.clone();
            move || {
                let setup =
                    reader::Apartment::new().and_then(|apt| Ok((apt, reader::automation()?)));
                let (_apt, client) = match setup {
                    Ok(v) => v,
                    Err(e) => {
                        let _ = ready.send(Err(reader::io_error(e)));
                        return;
                    }
                };
                let _ = ready.send(Ok(()));
                while rx.recv().is_ok() {
                    thread::sleep(Duration::from_millis(55));
                    let Some(mut ticket) = latest.lock().ok().and_then(|mut s| s.take()) else {
                        continue;
                    };
                    if !ticket.current() {
                        ticket.trace(QaStage::StaleBeforeRead);
                        continue;
                    }
                    let (value, point) = match reader::read(&client, &ticket, owner, limit) {
                        Ok(Some(value)) => value,
                        Ok(None) => {
                            ticket.trace(QaStage::ReadEmpty);
                            continue;
                        }
                        Err(error) => {
                            ticket.trace(QaStage::ReadError(error.code().0));
                            continue;
                        }
                    };
                    ticket.point = point;
                    let (text, oversized) = match value {
                        Text::Oversized => (String::new(), true),
                        Text::Value(s) => (s, false),
                    };
                    if ticket.current() {
                        ticket.trace(QaStage::SelectionReady);
                        emit(Event::Selection {
                            ticket,
                            text,
                            oversized,
                        });
                    } else {
                        ticket.trace(QaStage::StaleAfterRead);
                    }
                }
            }
        })?;
        if let Err(e) = init.recv().map_err(io::Error::other).and_then(|r| r) {
            let _ = reader.join();
            return Err(e);
        }
        let sampler = thread::Builder::new()
            .name("selection-gestures".into())
            .spawn({
                let live = live.clone();
                move || {
                    let select_all = match SelectAllHook::install() {
                        Ok(hook) => Some(hook),
                        Err(error) => {
                            live.trace
                                .record(0, QaStage::SelectAllHookUnavailable(error.code().0));
                            None
                        }
                    };
                    let mut gestures = Gestures::default();
                    let mut prev = HWND::default();
                    let mut sampled_left = false;
                    let mut origin = (0, 0);
                    let double_click =
                        Duration::from_millis(u64::from(unsafe { GetDoubleClickTime() }));
                    let sample_interval = Duration::from_millis(16);
                    while !live.stopped.load(Ordering::Acquire) {
                        let hwnd = unsafe { GetForegroundWindow() };
                        let selected_all = select_all.as_ref().is_some_and(|hook| hook.take(hwnd));
                        let changed = hwnd != prev;
                        if changed {
                            prev = hwnd;
                            gestures = Gestures::default();
                            let generation = live.generation.fetch_add(1, Ordering::AcqRel) + 1;
                            live.trace.record(generation, QaStage::ForegroundChanged);
                        }
                        let pid = pid(hwnd);
                        let mut pt = POINT::default();
                        if pid != 0
                            && pid != std::process::id()
                            && unsafe { GetCursorPos(&mut pt) }.is_ok()
                        {
                            let point = (pt.x, pt.y);
                            let held = |key: VIRTUAL_KEY| unsafe {
                                GetAsyncKeyState(i32::from(key.0)) < 0
                            };
                            let nav = held(VK_SHIFT)
                                && [
                                    VK_LEFT, VK_RIGHT, VK_UP, VK_DOWN, VK_HOME, VK_END, VK_NEXT,
                                    VK_PRIOR,
                                ]
                                .into_iter()
                                .any(held);
                            let left = held(VK_LBUTTON);
                            let gesture = gestures
                                .update(point, left, nav, Instant::now(), double_click)
                                .or_else(|| (selected_all && !left).then_some(Gesture::Keyboard));
                            if gesture == Some(Gesture::Begin) {
                                origin = point;
                            }
                            if live.trace.enabled()
                                && left != std::mem::replace(&mut sampled_left, left)
                            {
                                let stage = if left {
                                    QaStage::MouseDownSampled
                                } else {
                                    QaStage::MouseUpSampled
                                };
                                live.trace
                                    .record(live.generation.load(Ordering::Acquire), stage);
                            }
                            if changed || gesture.is_some() {
                                let hit = unsafe { GetAncestor(WindowFromPoint(pt), GA_ROOT) };
                                let ticket = Ticket {
                                    deadline: Instant::now() + Duration::from_millis(1600),
                                    generation: live.generation.fetch_add(1, Ordering::AcqRel) + 1,
                                    live: live.clone(),
                                    hwnd: hwnd.0 as isize,
                                    pid,
                                    point,
                                    origin,
                                    keyboard: gesture == Some(Gesture::Keyboard),
                                };
                                if ticket.keyboard {
                                    ticket.trace(QaStage::KeyboardRecognized);
                                } else if gesture == Some(Gesture::Mouse) {
                                    ticket.trace(if hit == hwnd {
                                        QaStage::MouseRecognized
                                    } else {
                                        QaStage::MouseWindowMismatch
                                    });
                                }
                                if gesture == Some(Gesture::Keyboard)
                                    || (gesture == Some(Gesture::Mouse) && hit == hwnd)
                                {
                                    if let Ok(mut slot) = latest.lock() {
                                        *slot = Some(ticket);
                                    }
                                    let _ = tx.try_send(());
                                } else if changed || hit == hwnd {
                                    emit(Event::Outside(ticket));
                                }
                            }
                        }
                        if let Some(hook) = &select_all {
                            hook.wait_until(Instant::now() + sample_interval);
                        } else {
                            thread::sleep(sample_interval);
                        }
                    }
                }
            });
        match sampler {
            Ok(sampler) => Ok(Self {
                live,
                sampler,
                reader,
            }),
            Err(err) => {
                let _ = reader.join();
                Err(err)
            }
        }
    }
    pub fn invalidate(&self) {
        self.live.generation.fetch_add(1, Ordering::AcqRel);
    }

    pub fn stop(self) {
        self.live.stopped.store(true, Ordering::Release);
        let _ = self.sampler.join();
        let _ = self.reader.join();
    }
}
