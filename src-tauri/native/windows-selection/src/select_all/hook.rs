use super::SelectAll;
use std::{cell::Cell, thread, time::Instant};
use windows::{
    core::{Result, PCWSTR},
    Win32::{
        Foundation::{HWND, LPARAM, LRESULT, WAIT_FAILED, WAIT_OBJECT_0, WPARAM},
        System::LibraryLoader::GetModuleHandleW,
        UI::{Input::KeyboardAndMouse::*, WindowsAndMessaging::*},
    },
};

thread_local! {
    static SELECT_ALL: Cell<SelectAll> = const { Cell::new(SelectAll(None)) };
}

pub(crate) struct Hook(HHOOK);

impl Hook {
    pub(crate) fn install() -> Result<Self> {
        let module = unsafe { GetModuleHandleW(PCWSTR::null())? };
        let hook =
            unsafe { SetWindowsHookExW(WH_KEYBOARD_LL, Some(on_key), Some(module.into()), 0)? };
        Ok(Self(hook))
    }

    pub(crate) fn take(&self, window: HWND) -> bool {
        SELECT_ALL.with(|slot| {
            let mut pending = slot.get();
            let ready = pending.take(window.0 as isize, Instant::now(), || {
                held(VK_CONTROL) || held(VK_A)
            });
            slot.set(pending);
            ready
        })
    }

    pub(crate) fn wait_until(&self, next_sample: Instant) {
        // Win32 dispatches the hook on the installing thread via sent messages.
        // Pump those messages while keeping the existing mouse/Shift sample cadence.
        while let Some(remaining) = next_sample.checked_duration_since(Instant::now()) {
            let millis = remaining.as_millis().max(1) as u32;
            let status = unsafe {
                MsgWaitForMultipleObjectsEx(None, millis, QS_SENDMESSAGE, MWMO_INPUTAVAILABLE)
            };
            if status != WAIT_OBJECT_0 {
                if status == WAIT_FAILED {
                    thread::sleep(remaining);
                }
                break;
            }
            let mut message = MSG::default();
            let _ =
                unsafe { PeekMessageW(&mut message, None, 0, 0, PM_NOREMOVE | PM_QS_SENDMESSAGE) };
        }
    }
}

impl Drop for Hook {
    fn drop(&mut self) {
        let _ = unsafe { UnhookWindowsHookEx(self.0) };
        SELECT_ALL.set(SelectAll::default());
    }
}

fn held(key: VIRTUAL_KEY) -> bool {
    unsafe { GetAsyncKeyState(i32::from(key.0)) < 0 }
}

unsafe extern "system" fn on_key(code: i32, message: WPARAM, data: LPARAM) -> LRESULT {
    if code == HC_ACTION as i32 && message.0 == WM_KEYDOWN as usize && data.0 != 0 {
        // Win32 supplies a valid payload for HC_ACTION until the callback returns.
        let event = unsafe { &*(data.0 as *const KBDLLHOOKSTRUCT) };
        // The current A press is not in the asynchronous state yet. Ignore auto-repeat.
        if event.vkCode == u32::from(VK_A.0)
            && !held(VK_A)
            && held(VK_CONTROL)
            && ![VK_SHIFT, VK_MENU, VK_LWIN, VK_RWIN].into_iter().any(held)
        {
            let window = unsafe { GetForegroundWindow() };
            let _ = SELECT_ALL.try_with(|slot| {
                let mut pending = slot.get();
                pending.press(window.0 as isize, Instant::now());
                slot.set(pending);
            });
        }
    }
    unsafe { CallNextHookEx(None, code, message, data) }
}
