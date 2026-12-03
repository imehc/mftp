use super::{focused_element, window_pid, Source, FIXTURE, SELECTION_LIMIT_BYTES};
use std::{
    mem, slice, thread,
    time::{Duration, Instant},
};
use windows::{
    core::{Error, Result},
    Win32::{
        Foundation::{E_FAIL, HGLOBAL},
        System::{
            DataExchange::{
                CloseClipboard, GetClipboardData, GetClipboardOwner, GetClipboardSequenceNumber,
                IsClipboardFormatAvailable, OpenClipboard,
            },
            Memory::{GlobalLock, GlobalSize, GlobalUnlock},
            Ole::CF_UNICODETEXT,
        },
        UI::{
            Accessibility::IUIAutomation2,
            Input::KeyboardAndMouse::{
                GetAsyncKeyState, SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT,
                KEYBD_EVENT_FLAGS, KEYEVENTF_KEYUP, VIRTUAL_KEY, VK_C, VK_CONTROL, VK_LWIN,
                VK_MENU, VK_RWIN, VK_SHIFT,
            },
        },
    },
};

const CLIPBOARD_FIXTURE: &str = "MFTP disposable clipboard QA";
const TEXT_FORMAT: u32 = CF_UNICODETEXT.0 as u32;

struct OpenedClipboard;

impl OpenedClipboard {
    fn open() -> Result<Self> {
        unsafe { OpenClipboard(None)? };
        Ok(Self)
    }

    fn matches_text(&self, expected: &str) -> Result<bool> {
        unsafe {
            if IsClipboardFormatAvailable(TEXT_FORMAT).is_err() {
                return Ok(false);
            }
            let handle = HGLOBAL(GetClipboardData(TEXT_FORMAT)?.0);
            let len = GlobalSize(handle) / mem::size_of::<u16>();
            let ptr = GlobalLock(handle).cast::<u16>();
            if ptr.is_null() {
                return Err(Error::from_thread());
            }
            // The open clipboard owns the handle, and the lock keeps its payload stable.
            let units = slice::from_raw_parts(ptr, len.min(SELECTION_LIMIT_BYTES + 1));
            let matches = units
                .iter()
                .position(|unit| *unit == 0)
                .is_some_and(|end| units[..end].iter().copied().eq(expected.encode_utf16()));
            let _ = GlobalUnlock(handle);
            Ok(matches)
        }
    }
}

impl Drop for OpenedClipboard {
    fn drop(&mut self) {
        let _ = unsafe { CloseClipboard() };
    }
}

pub(super) fn probe(automation: &IUIAutomation2, source: Source) -> Result<()> {
    if focused_element(automation, source)?.is_none() {
        return Err(Error::new(
            E_FAIL,
            "The foreground element cannot be used for the copy test",
        ));
    }
    let baseline = {
        let clipboard = OpenedClipboard::open()?;
        if !clipboard.matches_text(CLIPBOARD_FIXTURE)? {
            return Err(Error::new(
                E_FAIL,
                "Set the disposable QA clipboard text before running --copy",
            ));
        }
        unsafe { GetClipboardSequenceNumber() }
    };
    if !source.is_foreground()
        || [VK_CONTROL, VK_C, VK_SHIFT, VK_MENU, VK_LWIN, VK_RWIN]
            .iter()
            .any(|key| unsafe { GetAsyncKeyState(i32::from(key.0)) < 0 })
        || unsafe { GetClipboardSequenceNumber() } != baseline
    {
        return Err(Error::new(
            E_FAIL,
            "The test needs a stable foreground window and clipboard with no shortcut keys held",
        ));
    }
    let started = Instant::now();
    send_copy()?;
    let result = wait_for_copy(source, baseline, started)?;
    println!(
        "clipboard.selection={result} elapsed.ms={}",
        started.elapsed().as_millis()
    );
    Ok(())
}

fn wait_for_copy(source: Source, baseline: u32, started: Instant) -> Result<&'static str> {
    while started.elapsed() < Duration::from_millis(500) {
        if !source.is_foreground() {
            return Ok("foreground-changed");
        }
        if let Ok(clipboard) = OpenedClipboard::open() {
            let owner_pid = unsafe { GetClipboardOwner() }.ok().and_then(window_pid);
            if owner_pid == Some(source.pid) {
                // A delayed-rendered format can advance the sequence only after it is read.
                let matches = clipboard.matches_text(FIXTURE)?;
                if unsafe { GetClipboardSequenceNumber() } != baseline {
                    return Ok(if matches {
                        "fixture-match"
                    } else {
                        "different-or-unavailable"
                    });
                }
            } else if unsafe { GetClipboardSequenceNumber() } != baseline {
                return Ok("clipboard-owner-changed");
            }
        }
        thread::sleep(Duration::from_millis(15));
    }
    Ok("no-change")
}

fn send_copy() -> Result<()> {
    let inputs = [
        key(VK_CONTROL, KEYBD_EVENT_FLAGS::default()),
        key(VK_C, KEYBD_EVENT_FLAGS::default()),
        key(VK_C, KEYEVENTF_KEYUP),
        key(VK_CONTROL, KEYEVENTF_KEYUP),
    ];
    let input_size = mem::size_of::<INPUT>() as i32;
    let sent = unsafe { SendInput(&inputs, input_size) };
    if sent == inputs.len() as u32 {
        return Ok(());
    }
    let error = Error::new(
        E_FAIL,
        format!("Windows accepted {sent} of four copy key events"),
    );
    // Release injected keys if Windows accepted only the start of the chord.
    let release = match sent {
        1 | 3 => &inputs[3..],
        2 => &inputs[2..],
        _ => &[],
    };
    if !release.is_empty() {
        unsafe { SendInput(release, input_size) };
    }
    Err(error)
}

fn key(virtual_key: VIRTUAL_KEY, flags: KEYBD_EVENT_FLAGS) -> INPUT {
    INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: virtual_key,
                dwFlags: flags,
                ..Default::default()
            },
        },
    }
}
