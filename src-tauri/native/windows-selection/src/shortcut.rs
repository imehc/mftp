use std::mem;
use windows::{
    core::{Error, Result},
    Win32::{Foundation::E_FAIL, UI::Input::KeyboardAndMouse::*},
};
pub(super) fn available() -> bool {
    [
        VK_CONTROL, VK_C, VK_SHIFT, VK_MENU, VK_LWIN, VK_RWIN, VK_LBUTTON,
    ]
    .into_iter()
    .all(|key| unsafe { GetAsyncKeyState(i32::from(key.0)) >= 0 })
}
pub(super) fn send_copy() -> Result<()> {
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
