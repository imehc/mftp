use crate::error::AppResult;
use serde::{Deserialize, Serialize};
use specta::Type;

#[cfg(target_os = "macos")]
pub(crate) mod native;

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
pub enum SelectionAction {
    OpenAccessibility,
    RevealApplication,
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
        native::on_main(&window.clone(), move || native::action(&window, action)).await
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (window, action);
        Err(crate::error::AppError::external(
            "selection:unsupported",
            "macOS required",
        ))
    }
}

#[tauri::command]
#[specta::specta]
pub async fn selection_status(window: tauri::WebviewWindow) -> AppResult<SelectionStatus> {
    #[cfg(target_os = "macos")]
    {
        native::on_main(&window, || Ok(native::status())).await
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = window;
        Err(crate::error::AppError::external(
            "selection:unsupported",
            "macOS required",
        ))
    }
}

#[tauri::command]
#[specta::specta]
pub fn selection_current(window: tauri::WebviewWindow) -> AppResult<Option<SelectionCandidate>> {
    #[cfg(target_os = "macos")]
    {
        native::current(&window)
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = window;
        Err(crate::error::AppError::external(
            "selection:unsupported",
            "macOS required",
        ))
    }
}
