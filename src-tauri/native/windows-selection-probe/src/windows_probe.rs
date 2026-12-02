use crate::selection_text::{normalize, SELECTION_LIMIT_BYTES};
use std::{
    cell::RefCell,
    sync::{
        atomic::{AtomicU64, Ordering},
        mpsc::{self, SyncSender},
    },
    thread,
    time::{Duration, Instant},
};
use windows::{
    core::{Error, Result, PCWSTR},
    Win32::{
        Foundation::{
            E_FAIL, E_INVALIDARG, E_NOINTERFACE, HWND, LPARAM, LRESULT, POINT, RECT, WPARAM,
        },
        System::{
            Com::{
                CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_INPROC_SERVER,
                COINIT_MULTITHREADED,
            },
            LibraryLoader::GetModuleHandleW,
        },
        UI::{
            Accessibility::{
                CUIAutomation8, IUIAutomation2, IUIAutomationElement, IUIAutomationTextPattern,
                UIA_TextPatternId, UIA_E_NOTSUPPORTED,
            },
            HiDpi::{
                GetDpiForWindow, SetProcessDpiAwarenessContext,
                DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2,
            },
            WindowsAndMessaging::{
                CallNextHookEx, DispatchMessageW, GetCursorPos, GetForegroundWindow, GetMessageW,
                GetWindowRect, GetWindowThreadProcessId, KillTimer, SetTimer, SetWindowsHookExW,
                UnhookWindowsHookEx, HC_ACTION, HHOOK, LLMHF_INJECTED, MSG, MSLLHOOKSTRUCT,
                WH_MOUSE_LL, WM_LBUTTONDOWN, WM_LBUTTONUP, WM_TIMER,
            },
        },
    },
};

mod copy;

const FIXTURE: &str = "MFTP selection QA 选区 🐱";
const SWITCH_DELAY: Duration = Duration::from_secs(5);
static GENERATION: AtomicU64 = AtomicU64::new(0);

thread_local! {
    static MOUSE_EVENTS: RefCell<Option<SyncSender<MouseEvent>>> = const { RefCell::new(None) };
}

#[derive(Clone, Copy, PartialEq, Eq)]
struct Source {
    hwnd: usize,
    pid: u32,
}

impl Source {
    fn foreground() -> Option<Self> {
        let hwnd = unsafe { GetForegroundWindow() };
        let pid = window_pid(hwnd)?;
        Some(Self {
            hwnd: hwnd.0 as usize,
            pid,
        })
    }

    fn is_foreground(self) -> bool {
        Self::foreground() == Some(self)
    }

    fn report_position(self, point: POINT) -> Result<()> {
        let hwnd = HWND(self.hwnd as _);
        let mut rect = RECT::default();
        unsafe { GetWindowRect(hwnd, &mut rect)? };
        let dpi = unsafe { GetDpiForWindow(hwnd) };
        println!(
            "source.pid={} pointer=({}, {}) window=({}, {}, {}, {}) window.dpi={dpi}",
            self.pid, point.x, point.y, rect.left, rect.top, rect.right, rect.bottom
        );
        Ok(())
    }
}

fn window_pid(hwnd: HWND) -> Option<u32> {
    let mut pid = 0;
    let window_thread = unsafe { GetWindowThreadProcessId(hwnd, Some(&mut pid)) };
    (window_thread != 0 && pid != 0).then_some(pid)
}

struct ComApartment;

impl ComApartment {
    fn initialize() -> Result<Self> {
        unsafe { CoInitializeEx(None, COINIT_MULTITHREADED).ok()? };
        Ok(Self)
    }
}

impl Drop for ComApartment {
    fn drop(&mut self) {
        unsafe { CoUninitialize() };
    }
}

struct MouseHook(HHOOK);

impl Drop for MouseHook {
    fn drop(&mut self) {
        let _ = unsafe { UnhookWindowsHookEx(self.0) };
    }
}

struct MouseEvent {
    source: Source,
    point: POINT,
    generation: u64,
    started: Instant,
}

unsafe extern "system" fn mouse_callback(code: i32, message: WPARAM, data: LPARAM) -> LRESULT {
    if code == HC_ACTION as i32
        && matches!(message.0 as u32, WM_LBUTTONDOWN | WM_LBUTTONUP)
        && data.0 != 0
    {
        // Win32 supplies a valid hook payload for HC_ACTION until this callback returns.
        let event = unsafe { &*(data.0 as *const MSLLHOOKSTRUCT) };
        if event.flags & LLMHF_INJECTED == 0 {
            let generation = GENERATION.fetch_add(1, Ordering::Relaxed) + 1;
            if message.0 as u32 == WM_LBUTTONUP {
                MOUSE_EVENTS.with_borrow(|sender| {
                    if let (Some(sender), Some(source)) = (sender.as_ref(), Source::foreground()) {
                        let _ = sender.try_send(MouseEvent {
                            source,
                            point: event.pt,
                            generation,
                            started: Instant::now(),
                        });
                    }
                });
            }
        }
    }
    unsafe { CallNextHookEx(None, code, message, data) }
}

pub(super) fn run() -> Result<()> {
    let mut args = std::env::args().skip(1);
    let mode = args.next();
    if mode.as_deref() == Some("--help") {
        println!("Usage: mftp-windows-selection-probe [--watch | --copy]");
        return Ok(());
    }
    if args.next().is_some() || !matches!(mode.as_deref(), None | Some("--watch" | "--copy")) {
        return Err(Error::new(E_INVALIDARG, "Use --help for probe modes"));
    }
    unsafe { SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2)? };
    if mode.as_deref() == Some("--watch") {
        return watch_probe();
    }

    println!("Switch to the test application and select the fixture within 5 seconds.");
    thread::sleep(SWITCH_DELAY);
    let source = Source::foreground().ok_or_else(|| Error::new(E_FAIL, "No foreground window"))?;
    let _com = ComApartment::initialize()?;
    let automation = automation()?;
    let mut point = POINT::default();
    unsafe { GetCursorPos(&mut point)? };
    source.report_position(point)?;
    if mode.as_deref() == Some("--copy") {
        copy::probe(&automation, source)
    } else {
        let started = Instant::now();
        let outcome = read_selection(&automation, source);
        report_selection(outcome, started);
        Ok(())
    }
}

fn automation() -> Result<IUIAutomation2> {
    unsafe {
        let automation: IUIAutomation2 =
            CoCreateInstance(&CUIAutomation8, None, CLSCTX_INPROC_SERVER)?;
        automation.SetConnectionTimeout(500)?;
        automation.SetTransactionTimeout(750)?;
        Ok(automation)
    }
}

fn focused_element(
    automation: &IUIAutomation2,
    source: Source,
) -> Result<Option<IUIAutomationElement>> {
    if !source.is_foreground() || source.pid == std::process::id() {
        return Ok(None);
    }
    unsafe {
        let element = automation.GetFocusedElement()?;
        if element.CurrentProcessId()? as u32 != source.pid
            || element.CurrentIsPassword()?.as_bool()
        {
            return Ok(None);
        }
        Ok(Some(element))
    }
}

fn read_selection(automation: &IUIAutomation2, source: Source) -> Result<&'static str> {
    let Some(element) = focused_element(automation, source)? else {
        return Ok("focus-skipped");
    };
    unsafe {
        let pattern: IUIAutomationTextPattern = match element.GetCurrentPatternAs(UIA_TextPatternId)
        {
            Ok(pattern) => pattern,
            Err(error)
                if error.code() == E_NOINTERFACE || error.code().0 as u32 == UIA_E_NOTSUPPORTED =>
            {
                return Ok("text-pattern-unavailable");
            }
            Err(error) => return Err(error),
        };
        let ranges = pattern.GetSelection()?;
        match ranges.Length()? {
            0 => return Ok("empty"),
            1 => {}
            _ => return Ok("multiple-ranges"),
        }
        let text = ranges
            .GetElement(0)?
            .GetText(SELECTION_LIMIT_BYTES as i32 + 1)?;
        if text.len() > SELECTION_LIMIT_BYTES {
            return Ok("oversized");
        }
        if !source.is_foreground() {
            return Ok("foreground-changed");
        }
        let Ok(text) = String::try_from(text) else {
            return Ok("invalid-utf16");
        };
        Ok(match normalize(&text) {
            Some(FIXTURE) => "fixture-match",
            Some(_) => "other-selection",
            None => "empty-or-filtered",
        })
    }
}

fn report_selection(outcome: Result<&str>, started: Instant) {
    let elapsed = started.elapsed().as_millis();
    match outcome {
        Ok(status) => println!("uia.selection={status} elapsed.ms={elapsed}"),
        Err(error) => println!(
            "uia.hresult=0x{:08X} elapsed.ms={elapsed}",
            error.code().0 as u32
        ),
    }
}

fn watch_probe() -> Result<()> {
    let (sender, receiver) = mpsc::sync_channel::<MouseEvent>(1);
    let module = unsafe { GetModuleHandleW(PCWSTR::null())? };
    let hook = MouseHook(unsafe {
        SetWindowsHookExW(WH_MOUSE_LL, Some(mouse_callback), Some(module.into()), 0)?
    });
    let timer = unsafe { SetTimer(None, 0, 30_000, None) };
    if timer == 0 {
        return Err(Error::from_thread());
    }

    // The low-level hook runs on the thread that installed it.
    MOUSE_EVENTS.replace(Some(sender));
    println!("Watching mouse-up events for 30 seconds.");
    let reader = thread::spawn(move || -> Result<()> {
        let _com = ComApartment::initialize()?;
        let automation = automation()?;
        while let Ok(event) = receiver.recv() {
            // Give the target app time to commit the selection after mouse-up.
            thread::sleep(Duration::from_millis(60));
            if GENERATION.load(Ordering::Relaxed) != event.generation {
                continue;
            }
            let outcome = read_selection(&automation, event.source);
            if GENERATION.load(Ordering::Relaxed) == event.generation
                && event.source.is_foreground()
            {
                event.source.report_position(event.point)?;
                report_selection(outcome, event.started);
            }
        }
        Ok(())
    });
    let messages = run_message_loop(timer);
    let timer_result = unsafe { KillTimer(None, timer) };
    drop(hook);
    GENERATION.fetch_add(1, Ordering::Relaxed);
    MOUSE_EVENTS.replace(None);
    let reader_result = reader.join();
    messages?;
    timer_result?;
    reader_result.map_err(|_| Error::new(E_FAIL, "UI Automation reader stopped unexpectedly"))?
}

fn run_message_loop(timer: usize) -> Result<()> {
    let mut message = MSG::default();
    loop {
        let result = unsafe { GetMessageW(&mut message, None, 0, 0) };
        match result.0 {
            -1 => return Err(Error::from_thread()),
            0 => return Ok(()),
            _ if message.message == WM_TIMER && message.wParam.0 == timer => return Ok(()),
            _ => {
                unsafe { DispatchMessageW(&message) };
            }
        }
    }
}
