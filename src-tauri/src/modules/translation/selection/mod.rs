use crate::error::AppResult;
use serde::{Deserialize, Serialize};
use specta::Type;
#[cfg(any(target_os = "macos", windows))]
use tauri::Manager;

#[cfg(any(target_os = "macos", windows))]
pub(crate) mod native;
#[cfg(any(target_os = "macos", windows, test))]
mod state;

#[derive(Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SelectionCandidate {
    pub id: String,
    pub text: String,
    pub expanded: bool,
    pub pinned: bool,
    pub too_long: bool,
    pub source: SelectionSource,
    pub waiting_for_request_id: Option<String>,
}

#[derive(Clone, Copy, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum SelectionSource {
    Mouse,
    Keyboard,
    #[cfg_attr(
        all(windows, not(test)),
        expect(
            dead_code,
            reason = "SelectionSource::Service is constructed by macOS Services"
        )
    )]
    Service,
}

#[derive(Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SelectionStatus {
    enabled: bool,
    trusted: bool,
    paused: bool,
    permission_app: Option<String>,
}

#[derive(Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum SelectionPositionMode {
    Follow,
    Fixed,
}

#[derive(Deserialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
#[cfg_attr(
    all(test, not(any(target_os = "macos", windows))),
    expect(
        dead_code,
        reason = "Desktop tests export the complete IPC contract without native selection handlers"
    )
)]
pub enum SelectionAction {
    OpenAccessibility,
    RevealApplication,
    ResetPermission,
    Enable {
        enabled: bool,
    },
    Labels {
        open: String,
        pause: String,
        resume: String,
        quit: String,
    },
    Offer {
        text: String,
    },
    PositionMode {
        mode: SelectionPositionMode,
    },
    OpenTool {
        id: String,
    },
    Presented {
        id: String,
        expanded: bool,
        height: Option<u32>,
    },
    Exited {
        id: String,
    },
    Expand {
        id: String,
    },
    Close {
        id: String,
    },
    SetPinned {
        id: String,
        pinned: bool,
    },
    Model {
        id: String,
    },
}

#[tauri::command]
#[specta::specta]
pub async fn selection_action(
    window: tauri::WebviewWindow,
    action: SelectionAction,
) -> AppResult<()> {
    #[cfg(target_os = "macos")]
    {
        if matches!(&action, SelectionAction::ResetPermission) {
            return native::reset_permission(&window).await;
        }
        native::on_main(&window.app_handle().clone(), move || {
            native::action(&window, action)
        })
        .await
    }
    #[cfg(target_os = "windows")]
    {
        native::platform::dispatch(window, action).await
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        let _ = (window, action);
        Err(crate::error::AppError::external(
            "selection:unsupported",
            "Desktop selection is unavailable on this platform",
        ))
    }
}

#[tauri::command]
#[specta::specta]
pub async fn selection_status(window: tauri::WebviewWindow) -> AppResult<SelectionStatus> {
    #[cfg(any(target_os = "macos", windows))]
    {
        native::on_main(window.app_handle(), || Ok(native::status())).await
    }

    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        let _ = window;
        Err(crate::error::AppError::external(
            "selection:unsupported",
            "Desktop selection is unavailable on this platform",
        ))
    }
}

#[tauri::command]
#[specta::specta]
pub fn selection_current(window: tauri::WebviewWindow) -> AppResult<Option<SelectionCandidate>> {
    #[cfg(any(target_os = "macos", windows))]
    {
        native::current(&window)
    }

    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        let _ = window;
        Err(crate::error::AppError::external(
            "selection:unsupported",
            "Desktop selection is unavailable on this platform",
        ))
    }
}
