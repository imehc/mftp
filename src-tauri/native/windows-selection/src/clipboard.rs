use super::{
    capture::Ticket,
    reader::{pid, Text},
};
use std::{
    mem, ptr, slice, thread,
    time::{Duration, Instant},
};
use windows::{
    core::{Error, Result},
    Win32::{
        Foundation::{
            GetLastError, GlobalFree, SetLastError, ERROR_SUCCESS, HANDLE, HGLOBAL, HWND, LPARAM,
            WPARAM,
        },
        System::{
            DataExchange::*,
            Memory::*,
            Ole::{CF_DIB, CF_DIBV5, CF_HDROP, CF_LOCALE, CF_OEMTEXT, CF_TEXT, CF_UNICODETEXT},
        },
        UI::WindowsAndMessaging::*,
    },
};

struct Open;
impl Open {
    fn new(owner: HWND) -> Result<Self> {
        unsafe { OpenClipboard(Some(owner))? };
        Ok(Self)
    }
    fn snapshot(&self) -> Result<Option<Vec<(u32, Block)>>> {
        let mut blocks = Vec::new();
        let mut format = 0;
        let mut budget = 8 * 1024 * 1024;
        loop {
            unsafe {
                SetLastError(ERROR_SUCCESS);
                format = EnumClipboardFormats(format);
            }
            if format == 0 {
                return if unsafe { GetLastError() } == ERROR_SUCCESS {
                    Ok(Some(blocks))
                } else {
                    Err(Error::from_thread())
                };
            }
            // Unknown/private formats may own GDI or COM handles. Never copy or empty them.
            if ![
                CF_TEXT,
                CF_OEMTEXT,
                CF_UNICODETEXT,
                CF_LOCALE,
                CF_DIB,
                CF_DIBV5,
                CF_HDROP,
            ]
            .iter()
            .any(|f| u32::from(f.0) == format)
            {
                return Ok(None);
            }
            let src = HGLOBAL(unsafe { GetClipboardData(format)? }.0);
            let size = unsafe { GlobalSize(src) };
            if size == 0 || size > budget {
                return Ok(None);
            }
            let dst = Block(unsafe { GlobalAlloc(GMEM_MOVEABLE, size)? });
            let origin = Locked::new(src)?;
            let target = Locked::new(dst.0)?;
            unsafe {
                ptr::copy_nonoverlapping(origin.ptr, target.ptr, size);
            }
            drop(target);
            drop(origin);
            blocks.push((format, dst));
            budget -= size;
        }
    }
    fn text(&self, limit: usize) -> Result<Option<Text>> {
        if unsafe { IsClipboardFormatAvailable(u32::from(CF_UNICODETEXT.0)) }.is_err() {
            return Ok(None);
        }
        let h = HGLOBAL(unsafe { GetClipboardData(u32::from(CF_UNICODETEXT.0))? }.0);
        let locked = Locked::new(h)?;
        let len = unsafe { GlobalSize(h) } / 2;
        let units = unsafe { slice::from_raw_parts(locked.ptr.cast::<u16>(), len.min(limit + 1)) };
        let Some(end) = units.iter().position(|unit| *unit == 0) else {
            return Ok((len > limit).then_some(Text::Oversized));
        };
        Ok(String::from_utf16(&units[..end]).ok().map(|s| {
            if s.len() > limit {
                Text::Oversized
            } else {
                Text::Value(s)
            }
        }))
    }
    fn restore(&self, entries: Vec<(u32, Block)>) -> Result<()> {
        unsafe { EmptyClipboard()? };
        let mut failure = None;
        for (format, data) in entries {
            match unsafe { SetClipboardData(format, Some(HANDLE(data.0 .0))) } {
                Ok(_) => mem::forget(data),
                Err(err) => failure = Some(err),
            }
        }
        failure.map_or(Ok(()), Err)
    }
}
impl Drop for Open {
    fn drop(&mut self) {
        let _ = unsafe { CloseClipboard() };
    }
}
struct Block(HGLOBAL);
impl Drop for Block {
    fn drop(&mut self) {
        let _ = unsafe { GlobalFree(Some(self.0)) };
    }
}
struct Locked {
    handle: HGLOBAL,
    ptr: *mut u8,
}
impl Locked {
    fn new(handle: HGLOBAL) -> Result<Self> {
        let ptr = unsafe { GlobalLock(handle) }.cast::<u8>();
        if ptr.is_null() {
            Err(Error::from_thread())
        } else {
            Ok(Self { handle, ptr })
        }
    }
}
impl Drop for Locked {
    fn drop(&mut self) {
        let _ = unsafe { GlobalUnlock(self.handle) };
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Target {
    Edit(HWND),
    Shortcut(HWND),
}

fn class_name(hwnd: HWND) -> Option<String> {
    let mut name = [0; 128];
    let length = unsafe { GetClassNameW(hwnd, &mut name) };
    (length > 0).then(|| String::from_utf16_lossy(&name[..length as usize]).to_ascii_lowercase())
}

fn target(ticket: &Ticket, editable: bool) -> Option<Target> {
    let mut gui = GUITHREADINFO {
        cbSize: mem::size_of::<GUITHREADINFO>() as u32,
        ..Default::default()
    };
    unsafe {
        GetGUIThreadInfo(GetWindowThreadProcessId(ticket.window(), None), &mut gui).ok()?;
    }
    let focus = gui.hwndFocus;
    if focus.is_invalid()
        || unsafe { GetAncestor(focus, GA_ROOT) } != ticket.window()
        || pid(focus) != ticket.pid
    {
        return None;
    }
    if matches!(
        class_name(focus)?.as_str(),
        "edit" | "richedit" | "richedit20a" | "richedit20w" | "richedit50w" | "richeditd2dpt"
    ) {
        return (unsafe { GetWindowLongW(focus, GWL_STYLE) } & ES_PASSWORD == 0)
            .then_some(Target::Edit(focus));
    }
    // Ctrl+C can interrupt a shell. Only use a positively identified text editor/document.
    if !editable
        || matches!(
            class_name(ticket.window())?.as_str(),
            "consolewindowclass" | "cascadia_hosting_window_class" | "pseudoconsolewindow"
        )
    {
        return None;
    }
    Some(Target::Shortcut(focus))
}

pub(super) fn copy(
    ticket: &Ticket,
    owner: isize,
    limit: usize,
    editable: bool,
    still_focused: impl Fn() -> bool,
) -> Result<Option<Text>> {
    let Some(destination) = target(ticket, editable) else {
        return Ok(None);
    };
    let owner = HWND(owner as _);
    if !still_focused() {
        return Ok(None);
    }
    let (saved, before) = {
        let guard = Open::new(owner)?;
        let Some(saved) = guard.snapshot()? else {
            return Ok(None);
        };
        (saved, unsafe { GetClipboardSequenceNumber() })
    };
    if !still_focused()
        || target(ticket, editable) != Some(destination)
        || unsafe { GetClipboardSequenceNumber() } != before
    {
        return Ok(None);
    }
    match destination {
        Target::Edit(edit) => {
            unsafe {
                SendMessageTimeoutW(
                    edit,
                    WM_COPY,
                    WPARAM(0),
                    LPARAM(0),
                    SMTO_ABORTIFHUNG | SMTO_BLOCK,
                    200,
                    None,
                )
            };
        }
        Target::Shortcut(_) => {
            if !super::shortcut::available() || !ticket.current() {
                return Ok(None);
            }
            super::shortcut::send_copy()?;
        }
    }
    let until = Instant::now() + Duration::from_millis(360);
    let mut observed = super::copy_revision::CopyRevision::new(before);
    loop {
        // Pin the first observed change even if another application has the clipboard open.
        let sequence = unsafe { GetClipboardSequenceNumber() };
        match observed.observe(sequence) {
            super::copy_revision::Revision::Replaced => return Ok(None),
            super::copy_revision::Revision::Copied => {
                if let Ok(guard) = Open::new(owner) {
                    if unsafe { GetClipboardSequenceNumber() } != sequence
                        || unsafe { GetClipboardOwner() }.ok().map(pid) != Some(ticket.pid)
                    {
                        return Ok(None);
                    }
                    let result = guard.text(limit);
                    if guard.restore(saved).is_err() {
                        eprintln!("Windows selection clipboard restoration failed");
                    }
                    return result;
                }
            }
            super::copy_revision::Revision::Unchanged => {}
        }
        if Instant::now() >= until {
            return Ok(None);
        }
        thread::sleep(Duration::from_millis(10));
    }
}
