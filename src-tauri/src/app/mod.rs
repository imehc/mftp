mod cleanup;
pub(crate) mod desktop_window;
mod lifecycle;
#[cfg(all(test, desktop))]
mod maintenance_export_tests;
#[cfg(any(mobile, test))]
pub(crate) mod mobile_navigation;
pub(crate) mod registry;
#[cfg(any(target_os = "macos", target_os = "ios"))]
mod runtime_config;
pub(crate) mod services;

use crate::error::AppResult;
use services::AppServices;
use std::sync::Arc;
use std::time::Duration;
use tauri::Manager;

pub(crate) fn run() -> AppResult<()> {
    #[allow(unused_mut)]
    let mut context = tauri::generate_context!();
    #[cfg(desktop)]
    desktop_window::prepare(context.config_mut());
    #[cfg(any(target_os = "macos", target_os = "ios"))]
    runtime_config::prepare(context.config_mut());
    let identifier = context.config().identifier.clone();
    let _ = std::thread::Builder::new()
        .name("mftp-tmp-cleanup".into())
        .spawn(move || cleanup::cleanup_stale_local_transfer_files(&identifier));
    let registry = registry::specta_builder();
    // Full developer bindings are exported by the host test catalog.

    let app = tauri::Builder::default();
    #[cfg(target_os = "macos")]
    let app = app.plugin(tauri_nspanel::init());
    #[cfg(desktop)]
    let app = app.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.unminimize();
            let _ = window.show();
            let _ = window.set_focus();
        }
    }));
    let app = app
        .plugin(tauri_plugin_opener::init())
        .plugin(crate::adapters::file_opener::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_os::init())
        .plugin(tauri_plugin_process::init());
    #[cfg(target_os = "ios")]
    let app = app.plugin(tauri_plugin_native_navigation::init());
    #[cfg(mobile)]
    let app = app.plugin(tauri_plugin_native_music::init());
    #[cfg(desktop)]
    let app = app
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(tauri_plugin_window_state::StateFlags::SIZE)
                .with_filter(|label| label == "main")
                .build(),
        )
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .plugin(tauri_plugin_updater::Builder::new().build());
    #[cfg(target_os = "android")]
    let app = app
        .plugin(tauri_plugin_keystore::init())
        .plugin(tauri_plugin_native_speech::init());
    #[cfg(target_os = "android")]
    let app = app.plugin(tauri_plugin_android_updater::init());

    let app = app
        .setup(|app| {
            #[cfg(target_os = "macos")]
            crate::adapters::window_chrome::install(app.handle())?;
            let services = services::install(app.handle())?;
            app.manage(services.lifecycle.clone());
            app.manage(services);
            #[cfg(any(target_os = "macos", windows))]
            crate::modules::translation::selection::native::install(app.handle());
            #[cfg(target_os = "android")]
            crate::adapters::speech::install(app.handle());
            Ok(())
        })
        .invoke_handler(guard_commands(registry.invoke_handler()))
        .build(context)?;

    app.run(on_run_event);
    Ok(())
}

fn guard_commands<R: tauri::Runtime>(
    commands: impl Fn(tauri::ipc::Invoke<R>) -> bool + Send + Sync + 'static,
) -> impl Fn(tauri::ipc::Invoke<R>) -> bool + Send + Sync + 'static {
    move |invoke| {
        #[cfg(any(target_os = "macos", windows))]
        {
            use crate::modules::translation::selection::native::{LABEL, PENDING_LABEL};
            let command = invoke.message.command();
            let allowed = match invoke.message.webview_ref().label() {
                LABEL => matches!(
                    command,
                    "selection_current"
                        | "selection_action"
                        | "translation_snapshot"
                        | "translation_run"
                        | "translation_cancel"
                        | "cjk_font_load"
                ),
                PENDING_LABEL => matches!(command, "selection_current" | "selection_action"),
                _ => true,
            };
            if !allowed {
                invoke.resolver.reject(crate::error::AppError::custom(
                    crate::error::CustomErrorCode::TranslationInputInvalid,
                ));
                return true;
            }
        }
        // Keep cleanup and shell navigation policy available while maintenance
        // or shutdown is draining the native worker.
        if matches!(
            invoke.message.command(),
            "diagnostics_clear" | "speech_stop"
        ) || (cfg!(mobile) && invoke.message.command() == "mobile_navigation_configure")
        {
            return commands(invoke);
        }
        let admission = invoke
            .message
            .webview_ref()
            .try_state::<Arc<lifecycle::Lifecycle>>()
            .map_or(Ok(()), |lifecycle| {
                if crate::modules::maintenance::reset::is_recovery_command(invoke.message.command())
                {
                    lifecycle.check_recovery_admission()
                } else {
                    lifecycle.check_admission()
                }
            });
        if let Err(error) = admission {
            invoke.resolver.reject(error);
            true
        } else {
            commands(invoke)
        }
    }
}

fn on_run_event(app: &tauri::AppHandle, event: tauri::RunEvent) {
    let Some(state) = app.try_state::<AppServices>() else {
        return;
    };
    #[cfg(target_os = "android")]
    {
        state.ai_credentials.on_run_event(&event);
        if matches!(
            event,
            tauri::RunEvent::ExitRequested { .. } | tauri::RunEvent::Exit
        ) {
            state.storage.clear_secret_cache();
        }
    }
    match event {
        #[cfg(any(target_os = "macos", windows))]
        tauri::RunEvent::WindowEvent {
            label,
            event: tauri::WindowEvent::CloseRequested { api, .. },
            ..
        } if label == "main" && crate::modules::translation::selection::native::enabled() => {
            if let Some(window) = app.get_webview_window("main") {
                if window.hide().is_ok() {
                    api.prevent_close();
                }
            }
        }
        #[cfg(target_os = "macos")]
        tauri::RunEvent::Reopen { .. } => {
            let _ = crate::modules::translation::selection::native::show_main(app);
        }

        #[cfg(desktop)]
        tauri::RunEvent::WindowEvent {
            label,
            event: tauri::WindowEvent::DragDrop(tauri::DragDropEvent::Drop { paths, .. }),
            ..
        } if label == "main" => {
            for path in &paths {
                if let Some(raw) = path.to_str() {
                    crate::modules::filesystem::allow_path(app, raw);
                }
            }
        }
        tauri::RunEvent::WindowEvent {
            label,
            event: tauri::WindowEvent::Focused(false),
            ..
        } if label == "main" => {
            crate::adapters::speech::stop_all(app, &state.speech);
            #[cfg(mobile)]
            let _ = state.translation.cancel_owner(&label);
        }
        tauri::RunEvent::WindowEvent {
            label,
            event: tauri::WindowEvent::Destroyed,
            ..
        } => {
            let _ = state.translation.cancel_owner(&label);
            if label == "main" {
                #[cfg(any(target_os = "macos", windows))]
                if !crate::modules::translation::selection::native::enabled()
                    && (app
                        .get_webview_window(crate::modules::translation::selection::native::LABEL)
                        .is_some()
                        || app
                            .get_webview_window(
                                crate::modules::translation::selection::native::PENDING_LABEL,
                            )
                            .is_some())
                {
                    app.exit(0);
                }
                state.diagnostics.clear();
            }
            crate::adapters::speech::stop_all(app, &state.speech);
        }
        tauri::RunEvent::ExitRequested { api, code, .. } => {
            state.diagnostics.clear();
            crate::adapters::speech::stop_all(app, &state.speech);
            if state.lifecycle.is_finished() {
                return;
            }
            // Tauri ignores prevent_exit for restart. Never turn a restart into
            // a regular exit; OS-forced exits are best effort, like RunEvent::Exit.
            api.prevent_exit();
            let resume_exit = (code != Some(tauri::RESTART_EXIT_CODE)).then_some(code.unwrap_or(0));
            shutdown(app, &state.lifecycle, resume_exit);
        }
        tauri::RunEvent::Exit => {
            #[cfg(target_os = "macos")]
            crate::modules::translation::selection::native::stop();
            state.diagnostics.clear();
            crate::adapters::speech::stop_all(app, &state.speech);
            shutdown(app, &state.lifecycle, None);
        }
        _ => {}
    }
}

fn shutdown(app: &tauri::AppHandle, lifecycle: &Arc<lifecycle::Lifecycle>, exit_code: Option<i32>) {
    if !lifecycle.begin_shutdown() {
        return;
    }
    let lifecycle = lifecycle.clone();
    let app = app.clone();
    // Manager stop routines may join threads. Keep them off Tauri's event loop.
    tauri::async_runtime::spawn_blocking(move || {
        let report = lifecycle.shutdown_blocking(Duration::from_secs(5));
        if report.completed() {
            cleanup::cleanup_stale_local_transfer_files(&app.config().identifier);
        } else {
            crate::runtime_log!(
                "shutdown incomplete: {:?}, pipeline idle: {}",
                report.unfinished,
                report.operations_idle
            );
        }
        // Let the second ExitRequested through only after cleanup has finished.
        lifecycle.finish_shutdown();
        if let Some(code) = exit_code {
            app.exit(code);
        }
    });
}

#[cfg(all(test, desktop))]
mod tests;
