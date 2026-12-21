use tauri::State;

use super::model::*;
use crate::app::services::AppServices;
use crate::error::AppResult;

// Non-macOS test hosts export the same signatures without compiling readers.
macro_rules! mac_source {
    (($($argument:expr),*), $operation:block) => {{
        #[cfg(target_os = "macos")]
        { $operation }
        #[cfg(not(target_os = "macos"))]
        {
            let _ = ($($argument),*);
            Err(crate::error::AppError::external(
                "agent_sessions:unsupported",
                "Local agent session access requires macOS",
            ))
        }
    }};
}

#[tauri::command]
#[specta::specta]
pub async fn agent_sessions_clear_cache(state: State<'_, AppServices>) -> AppResult<()> {
    mac_source!((state), {
        let service = state.agent_sessions.clone();
        state
            .executor
            .blocking_unlogged(move || service.clear_cache())
            .await
    })
}

#[tauri::command]
#[specta::specta]
pub async fn agent_sessions_storage(
    state: State<'_, AppServices>,
    generation: String,
    request_id: String,
) -> AppResult<AgentSessionStorage> {
    mac_source!((state, generation, request_id), {
        let service = state.agent_sessions.clone();
        let request = service.begin(request_id)?;
        state
            .executor
            .blocking_unlogged(move || {
                let _request = request;
                service.storage(&generation, &_request.cancel)
            })
            .await
    })
}

#[tauri::command]
#[specta::specta]
pub async fn agent_sessions_snapshot(
    app: tauri::AppHandle,
    state: State<'_, AppServices>,
    refresh: bool,
    request_id: String,
) -> AppResult<AgentSessionsSnapshot> {
    mac_source!((app, state, refresh, request_id), {
        use tauri::Emitter;
        let service = state.agent_sessions.clone();
        let event = (!refresh && uuid::Uuid::parse_str(&request_id).is_ok())
            .then(|| format!("agent-sessions://scan/{request_id}"));
        let request = service.begin(request_id)?;
        state
            .executor
            .blocking_unlogged(move || {
                let _request = request;
                service.scan(refresh, &_request.cancel, |progress| {
                    if let Some(name) = &event {
                        let _ = app.emit(name, progress);
                    }
                })
            })
            .await
    })
}

#[tauri::command]
#[specta::specta]
pub async fn agent_sessions_query(
    app: tauri::AppHandle,
    state: State<'_, AppServices>,
    input: AgentSessionQuery,
    request_id: String,
) -> AppResult<AgentSessionPage> {
    mac_source!(
        (
            app,
            state,
            request_id,
            input.generation,
            input.agent,
            input.archived,
            input.search,
            input.from,
            input.to,
            input.sort,
            input.min_bytes,
            input.offset,
            input.limit
        ),
        {
            use tauri::Emitter;
            let service = state.agent_sessions.clone();
            let event = (!input.search.trim().is_empty()
                && uuid::Uuid::parse_str(&request_id).is_ok())
            .then(|| format!("agent-sessions://query/{request_id}"));
            let request = service.begin(request_id)?;
            state
                .executor
                .blocking_unlogged(move || {
                    let _request = request;
                    service.query_with_progress(input, &_request.cancel, |progress| {
                        if let Some(name) = &event {
                            let _ = app.emit(name, progress);
                        }
                    })
                })
                .await
        }
    )
}

#[tauri::command]
#[specta::specta]
#[allow(clippy::too_many_arguments)]
pub async fn agent_session_detail(
    state: State<'_, AppServices>,
    generation: String,
    key: String,
    offset: Option<u32>,
    limit: u32,
    only_chat: bool,
    match_index: Option<u32>,
    request_id: String,
) -> AppResult<AgentSessionDetail> {
    mac_source!(
        (
            state,
            generation,
            key,
            offset,
            limit,
            only_chat,
            match_index,
            request_id
        ),
        {
            let service = state.agent_sessions.clone();
            let request = service.begin(request_id)?;
            state
                .executor
                .blocking_unlogged(move || {
                    let _request = request;
                    service.detail_page(
                        &generation,
                        &key,
                        offset,
                        limit,
                        only_chat,
                        match_index,
                        &_request.cancel,
                    )
                })
                .await
        }
    )
}

#[tauri::command]
#[specta::specta]
pub fn agent_sessions_cancel(state: State<'_, AppServices>, request_id: String) {
    #[cfg(target_os = "macos")]
    state.agent_sessions.cancel(&request_id);
    #[cfg(not(target_os = "macos"))]
    let _ = (state, request_id);
}

#[tauri::command]
#[specta::specta]
pub async fn agent_session_mutate(
    state: State<'_, AppServices>,
    generation: String,
    key: String,
    action: AgentSessionAction,
) -> AppResult<AgentSessionActionResult> {
    mac_source!((state, generation, key, action), {
        let service = state.agent_sessions.clone();
        let diagnostics = state.diagnostics.clone();
        let request = service.begin(format!("mutate:{}", uuid::Uuid::new_v4()))?;
        state
            .executor
            .blocking_unlogged(move || {
                let _request = request;
                service.mutate(&generation, &key, action, Some(diagnostics.as_ref()))
            })
            .await
    })
}

#[tauri::command]
#[specta::specta]
pub async fn agent_session_image(
    state: State<'_, AppServices>,
    generation: String,
    key: String,
    message_index: u32,
    image_index: u32,
    request_id: String,
) -> AppResult<AgentSessionImagePayload> {
    mac_source!(
        (
            state,
            generation,
            key,
            message_index,
            image_index,
            request_id
        ),
        {
            let service = state.agent_sessions.clone();
            let request = service.begin(request_id)?;
            state
                .executor
                .blocking_unlogged(move || {
                    let _request = request;
                    service.image(
                        &generation,
                        &key,
                        message_index,
                        image_index,
                        &_request.cancel,
                    )
                })
                .await
        }
    )
}
