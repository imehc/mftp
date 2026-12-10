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
            Ole::{
                CF_BITMAP, CF_DIB, CF_DIBV5, CF_ENHMETAFILE, CF_HDROP, CF_LOCALE, CF_METAFILEPICT,
                CF_OEMTEXT, CF_TEXT, CF_UNICODETEXT,
            },
        },
        UI::{Controls::EM_GETSEL, WindowsAndMessaging::*},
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
        let available =
            |format: u16| unsafe { IsClipboardFormatAvailable(u32::from(format)) }.is_ok();
        if !super::text::clipboard_is_text(
            available(CF_UNICODETEXT.0),
            [
                CF_BITMAP,
                CF_DIB,
                CF_DIBV5,
                CF_ENHMETAFILE,
                CF_METAFILEPICT,
                CF_HDROP,
            ]
            .into_iter()
            .any(|format| available(format.0)),
        ) {
            return Ok(None);
        }
        let h = HGLOBAL(unsafe { GetClipboardData(u32::from(CF_UNICODETEXT.0))? }.0);
        let locked = Locked::new(h)?;
        let len = unsafe { GlobalSize(h) } / 2;
        let units = unsafe { slice::from_raw_parts(locked.ptr.cast::<u16>(), len.min(limit + 1)) };
        let end = units.iter().position(|unit| *unit == 0);
        if end.is_none() && units.len() <= limit {
            return Ok(None);
        }
        Ok(super::text::decode(
            &units[..end.unwrap_or(units.len())],
            limit,
        ))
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
struct Target {
    window: HWND,
    start: u32,
    end: u32,
}

fn class_name(hwnd: HWND) -> Option<String> {
    let mut name = [0; 128];
    let length = unsafe { GetClassNameW(hwnd, &mut name) };
    (length > 0).then(|| String::from_utf16_lossy(&name[..length as usize]).to_ascii_lowercase())
}

fn target(ticket: &Ticket) -> Option<Target> {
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
        || !matches!(
            class_name(focus)?.as_str(),
            "edit" | "richedit" | "richedit20a" | "richedit20w" | "richedit50w" | "richeditd2dpt"
        )
        || unsafe { GetWindowLongW(focus, GWL_STYLE) } & ES_PASSWORD != 0
    {
        return None;
    }
    // Generic document roles cannot prove a selection. Only native edit controls
    // expose a selection range independently of the unavailable UIA TextPattern.
    let (mut start, mut end) = (u32::MAX, u32::MAX);
    let result = unsafe {
        SendMessageTimeoutW(
            focus,
            EM_GETSEL,
            WPARAM(std::ptr::from_mut(&mut start) as usize),
            LPARAM(std::ptr::from_mut(&mut end) as isize),
            SMTO_ABORTIFHUNG | SMTO_BLOCK,
            200,
            None,
        )
    };
    super::text::selected_range(result.0 != 0, start, end).then_some(Target {
        window: focus,
        start,
        end,
    })
}

pub(super) fn copy(
    ticket: &Ticket,
    owner: isize,
    limit: usize,
    still_focused: impl Fn() -> bool,
) -> Result<Option<Text>> {
    let Some(destination) = target(ticket) else {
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
        || target(ticket) != Some(destination)
        || unsafe { GetClipboardSequenceNumber() } != before
    {
        return Ok(None);
    }
    if !ticket.current() {
        return Ok(None);
    }
    unsafe {
        SendMessageTimeoutW(
            destination.window,
            WM_COPY,
            WPARAM(0),
            LPARAM(0),
            SMTO_ABORTIFHUNG | SMTO_BLOCK,
            200,
            None,
        );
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
                    // Restore our clipboard write even if its selection became stale.
                    let result = if ticket.current()
                        && still_focused()
                        && target(ticket) == Some(destination)
                    {
                        guard.text(limit)
                    } else {
                        Ok(None)
                    };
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
