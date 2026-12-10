use crate::{capture::Ticket, clipboard, QaStage};
use windows::{
    core::{Error, Result},
    Win32::{
        Foundation::{E_NOINTERFACE, HWND, POINT},
        System::Com::{
            CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_INPROC_SERVER,
            COINIT_MULTITHREADED,
        },
        UI::{
            Accessibility::{
                CUIAutomation8, IUIAutomation2, IUIAutomationElement, IUIAutomationTextPattern,
                TextPatternRangeEndpoint_End, TextPatternRangeEndpoint_Start,
                UIA_DocumentControlTypeId, UIA_EditControlTypeId, UIA_HyperlinkControlTypeId,
                UIA_TextControlTypeId, UIA_TextPatternId, UIA_E_NOTSUPPORTED,
            },
            WindowsAndMessaging::{GetAncestor, GetWindowThreadProcessId, GA_ROOT},
        },
    },
};

pub(crate) struct Apartment;
impl Apartment {
    pub fn new() -> Result<Self> {
        unsafe {
            CoInitializeEx(None, COINIT_MULTITHREADED).ok()?;
        }
        Ok(Self)
    }
}
impl Drop for Apartment {
    fn drop(&mut self) {
        unsafe { CoUninitialize() }
    }
}

pub(crate) fn automation() -> Result<IUIAutomation2> {
    unsafe {
        let client: IUIAutomation2 = CoCreateInstance(&CUIAutomation8, None, CLSCTX_INPROC_SERVER)?;
        client.SetConnectionTimeout(400)?;
        client.SetTransactionTimeout(500)?;
        Ok(client)
    }
}

pub(crate) fn pid(hwnd: HWND) -> u32 {
    let mut pid = 0;
    unsafe {
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
    }
    pid
}

fn focused(client: &IUIAutomation2, ticket: &Ticket) -> Result<Option<IUIAutomationElement>> {
    if !ticket.current() {
        return Ok(None);
    }
    unsafe {
        let element = client.GetFocusedElement()?;
        if element.CurrentIsPassword()?.as_bool() {
            return Ok(None);
        }
        if element.CurrentProcessId()? as u32 == ticket.pid {
            return Ok(Some(element));
        }
        // Multi-process providers can expose a renderer PID. Require an ancestor HWND in the captured window.
        let walker = client.RawViewWalker()?;
        let mut ancestor = element.clone();
        for _ in 0..16 {
            if !ticket.current() {
                break;
            }
            let hwnd = ancestor.CurrentNativeWindowHandle()?;
            if !hwnd.is_invalid() {
                return Ok((GetAncestor(hwnd, GA_ROOT) == ticket.window()).then_some(element));
            }
            ancestor = walker.GetParentElement(&ancestor)?;
        }
        Ok(None)
    }
}

fn mouse_in_text(
    client: &IUIAutomation2,
    ticket: &Ticket,
    focused: &IUIAutomationElement,
) -> Result<bool> {
    if ticket.keyboard {
        return Ok(true);
    }
    unsafe {
        let mut hit = client.ElementFromPoint(POINT {
            x: ticket.origin.0,
            y: ticket.origin.1,
        })?;
        if hit.CurrentIsPassword()?.as_bool()
            || ![
                UIA_EditControlTypeId,
                UIA_TextControlTypeId,
                UIA_DocumentControlTypeId,
                UIA_HyperlinkControlTypeId,
            ]
            .contains(&hit.CurrentControlType()?)
        {
            return Ok(false);
        }
        let walker = client.RawViewWalker()?;
        for _ in 0..16 {
            if !ticket.current() {
                return Ok(false);
            }
            if client.CompareElements(&hit, focused)?.as_bool() {
                return Ok(true);
            }
            hit = walker.GetParentElement(&hit)?;
        }
        Ok(false)
    }
}

pub(crate) use crate::text::Text;

pub(crate) fn read(
    client: &IUIAutomation2,
    ticket: &Ticket,
    owner: isize,
    limit: usize,
) -> Result<Option<(Text, (i32, i32))>> {
    let mut point = ticket.point;
    let Some(element) = focused(client, ticket)? else {
        ticket.trace(QaStage::FocusRejected);
        return Ok(None);
    };
    if !mouse_in_text(client, ticket, &element)? {
        ticket.trace(QaStage::FocusRejected);
        return Ok(None);
    }
    let still_focused = || -> bool {
        focused(client, ticket).ok().flatten().is_some_and(|now| {
            unsafe { client.CompareElements(&element, &now) }.is_ok_and(|same| same.as_bool())
        })
    };
    let pattern =
        unsafe { element.GetCurrentPatternAs::<IUIAutomationTextPattern>(UIA_TextPatternId) };
    let result = match pattern {
        Ok(pattern) => unsafe {
            let ranges = pattern.GetSelection()?;
            if ranges.Length()? != 1 {
                ticket.trace(QaStage::RangeCountRejected);
                return Ok(None);
            }
            let range = ranges.GetElement(0)?;
            if range.CompareEndpoints(
                TextPatternRangeEndpoint_Start,
                &range,
                TextPatternRangeEndpoint_End,
            )? == 0
            {
                return Ok(None);
            }
            if !ticket.keyboard && !super::range_anchor::contains(&range, ticket.origin) {
                return Ok(None);
            }
            let text = range.GetText(limit as i32 + 1)?;
            if ticket.keyboard {
                point = super::range_anchor::bottom_left(&range).unwrap_or(point);
            }
            super::text::decode(&text, limit)
        },
        Err(e)
            if e.code() == E_NOINTERFACE
                || e.code() == windows::Win32::Foundation::E_POINTER
                || e.code().0 as u32 == UIA_E_NOTSUPPORTED =>
        {
            ticket.trace(QaStage::ClipboardFallback);
            clipboard::copy(ticket, owner, limit, still_focused)?
        }
        Err(e) => return Err(e),
    };
    Ok(if still_focused() {
        result.map(|text| (text, point))
    } else {
        ticket.trace(QaStage::FocusChangedDuringRead);
        None
    })
}

pub(crate) fn io_error(err: Error) -> std::io::Error {
    std::io::Error::other(format!("Windows selection HRESULT {:#010x}", err.code().0))
}
