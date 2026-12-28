use super::{catalog, device::Device, download, files, model::*};
use crate::app::services::AppServices;
use crate::core::activity::OperationContext;
use crate::core::execution::run_blocking;
use crate::error::{AppError, AppResult, CustomErrorCode};
use tauri::{ipc::Channel, Emitter, State, WebviewWindow};

#[tauri::command]
#[specta::specta]
pub async fn translation_snapshot(state: State<'_, AppServices>) -> AppResult<TranslationSnapshot> {
    let service = state.translation.clone();
    state
        .executor
        .blocking_unlogged(move || service.snapshot())
        .await
}

#[tauri::command]
#[specta::specta]
pub async fn translation_select(
    state: State<'_, AppServices>,
    window: WebviewWindow,
    model_id: String,
) -> AppResult<()> {
    let service = state.translation.clone();
    let worker = service.begin(
        window.label().into(),
        uuid::Uuid::new_v4().to_string(),
        &model_id,
    )?;
    let target = model_id.clone();
    let result = run_blocking(move || service.select(&worker, &model_id)).await;
    let _ = window.emit("translation://models", ());
    state
        .executor
        .record_outcome(
            OperationContext::new("translation", "model_select", target),
            result.as_ref().err().cloned(),
        )
        .await;
    result
}

#[tauri::command]
#[specta::specta]
pub async fn translation_download(
    state: State<'_, AppServices>,
    window: WebviewWindow,
    model_id: String,
    request_id: String,
) -> AppResult<()> {
    let service = state.translation.clone();
    let worker = service.begin(window.label().into(), request_id.clone(), &model_id)?;
    let diagnostics = state.diagnostics.clone();
    let mut log = diagnostics.begin("translation", "model_download", &model_id);
    if let Some(entry) = log.as_mut() {
        entry.correlation(&request_id);
    }
    let mut context = OperationContext::new("translation", "model_download", &model_id);
    context.operation_id = log.as_ref().map(|entry| entry.id().to_owned());
    let result = state
        .executor
        .blocking_diagnostic(context, log, move || {
            let worker = worker;
            let model = catalog::find(&model_id)?;
            let device = Device::detect(&service.root);
            device.require(model)?;
            service.pin_selection(device)?;
            download::install(&service.root, model, &worker, &diagnostics)?;
            service.pin_selection(device)
        })
        .await;
    let _ = window.emit("translation://models", ());
    result
}

#[tauri::command]
#[specta::specta]
pub async fn translation_remove(
    state: State<'_, AppServices>,
    window: WebviewWindow,
    model_id: String,
) -> AppResult<()> {
    let service = state.translation.clone();
    let worker = service.begin(
        window.label().into(),
        uuid::Uuid::new_v4().to_string(),
        &model_id,
    )?;
    let target = model_id.clone();
    let result =
        run_blocking(move || service.remove(&worker, &model_id, Device::detect(&service.root)))
            .await;
    let _ = window.emit("translation://models", ());
    state
        .executor
        .record_outcome(
            OperationContext::new("translation", "model_remove", target),
            result.as_ref().err().cloned(),
        )
        .await;
    result
}

#[tauri::command]
#[specta::specta]
pub async fn translation_run(
    state: State<'_, AppServices>,
    window: WebviewWindow,
    request: TranslationRequest,
    on_output: Channel<TranslationOutput>,
) -> AppResult<String> {
    let service = state.translation.clone();
    if request.text.len() > 32768 || request.text.trim().is_empty() || request.text.contains('\0') {
        return Err(AppError::custom(CustomErrorCode::TranslationInputInvalid));
    }
    let begin = || {
        service.begin(
            window.label().into(),
            request.request_id.clone(),
            &request.model_id,
        )
    };
    #[cfg(any(target_os = "macos", windows))]
    let from_selection = window.label() == super::selection::native::LABEL;
    #[cfg(not(any(target_os = "macos", windows)))]
    let from_selection = false;
    #[cfg(any(target_os = "macos", windows))]
    let worker = if from_selection {
        super::selection::native::with_current(
            request.selection_id.as_deref(),
            &request.text,
            begin,
        )?
    } else {
        begin()?
    };
    #[cfg(not(any(target_os = "macos", windows)))]
    let worker = begin()?;
    let storage = state.storage.clone();
    run_blocking(move || {
        let mut request = request;
        let conn = storage.conn()?;
        let (prefs, generation) = super::preferences::read(&conn)?;
        super::direction::resolve(&mut request, &prefs);
        let output = service.generate(&worker, &request, |output| {
            on_output.send(output).map_err(AppError::from)
        })?;
        files::cancelled(&worker.cancel)?;
        if prefs.save_history {
            match super::preferences::record(&conn, generation, &request, &output, from_selection) {
                Ok(()) => {
                    let _ = window.emit_to("main", "translation://history", ());
                }
                Err(error) => {
                    crate::runtime_log!("translation history save failed: {}", error.code)
                }
            }
        }
        Ok(output)
    })
    .await
}

#[tauri::command]
#[specta::specta]
pub fn translation_cancel(
    state: State<'_, AppServices>,
    window: WebviewWindow,
    request_id: String,
) -> AppResult<()> {
    if uuid::Uuid::parse_str(&request_id).is_err() {
        return Err(AppError::custom(CustomErrorCode::TranslationInputInvalid));
    }
    state.translation.cancel(window.label(), &request_id);
    Ok(())
}
