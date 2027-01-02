use std::sync::Arc;
use tauri::{Emitter as _, Manager as _};

use super::lifecycle::Lifecycle;
use crate::adapters::{activity_log::StorageActivityLog, ai::AiKeychain, room_events};
use crate::core::{execution::Executor, operations::Operations};
use crate::error::AppResult;
use crate::modules::game_room::GameRoomManager;
use crate::modules::hosts::HostRepository;
use crate::modules::keys::KeyRepository;
#[cfg(desktop)]
use crate::modules::lan_transfer::{repository::LanRepository, LanTransferManager};
use crate::modules::maintenance::participants;
use crate::modules::todo::TodoRepository;
use crate::modules::vault::VaultRepository;
use crate::modules::{
    ai::{AiConfigurationService, AiRepository, AiTaskManager},
    poetry::sync::PoetryLibrary,
    ssh::{KnownHostsRepository, Manager},
};
use crate::storage::Storage;

pub(crate) type BackupProgressEmitter =
    Arc<dyn Fn(&str, crate::models::BackupProgress) + Send + Sync>;

/// The single shared service state injected via Tauri `State`.
#[derive(Clone)]
pub struct AppServices {
    #[cfg(target_os = "macos")]
    pub(crate) agent_sessions: Arc<crate::modules::agent_sessions::AgentSessionService>,
    pub(crate) diagnostics: Arc<crate::core::diagnostics::Diagnostics>,
    pub storage: Storage,
    pub ai_tasks: Arc<AiTaskManager>,
    pub(crate) ai_configuration: Arc<AiConfigurationService<AiKeychain>>,
    #[cfg(target_os = "android")]
    pub(crate) ai_credentials: Arc<AiKeychain>,
    pub manager: Arc<Manager>,
    #[cfg(desktop)]
    pub lan_transfer: Arc<LanTransferManager>,
    #[cfg(desktop)]
    pub(crate) lan_repository: LanRepository,
    pub(crate) host_repository: HostRepository,
    pub(crate) key_repository: KeyRepository,
    pub(crate) known_hosts_repository: KnownHostsRepository,
    pub(crate) vault_repository: VaultRepository,
    pub(crate) todo_repository: TodoRepository,
    pub(crate) todo_notes: Arc<crate::modules::todo::note_service::TodoNoteService>,
    #[cfg(desktop)]
    pub(crate) mcp: Arc<crate::modules::mcp::runtime::McpRuntime>,
    pub game_room: Arc<GameRoomManager>,
    pub poetry: Arc<PoetryLibrary>,
    pub(crate) translation: Arc<crate::modules::translation::TranslationService>,
    pub(crate) speech: Arc<crate::modules::speech::SpeechService>,
    pub(crate) music: Arc<crate::modules::music::MusicService>,
    pub(crate) backup_progress: BackupProgressEmitter,
    pub(crate) executor: Executor,
    pub(crate) lifecycle: Arc<Lifecycle>,
}

pub(super) fn install(app: &tauri::AppHandle) -> AppResult<AppServices> {
    let data_dir = app.path().app_data_dir()?;
    let logs = crate::core::logging::LogService::open(app.path().app_log_dir()?);
    crate::core::logging::install_runtime(&logs);
    let secrets = crate::adapters::secrets::install(app);
    let storage = Storage::with_logs(data_dir.clone(), logs.clone(), secrets)?;
    let operations = Arc::new(Operations::with_reset_gate(storage.reset_gate()));
    // One process-wide activity panel backs every external-service protocol.
    // Each revision is announced so the UI can update without polling; the
    // cursor in the snapshot stays authoritative, so a dropped event only
    // costs latency and never loses a record.
    let diagnostics = Arc::new(crate::core::diagnostics::Diagnostics::with_log_service(
        {
            let app = app.clone();
            Some(Arc::new(move || {
                if let Err(error) = app.emit(crate::transfer::ACTIVITY_PANEL_EVENT, ()) {
                    crate::runtime_log!(
                        "Activity panel event delivery failed: {}",
                        crate::error::AppError::from(error).code
                    );
                }
            }))
        },
        Some(logs),
    ));
    let mut lifecycle = Lifecycle::new(operations.clone());
    #[cfg(target_os = "macos")]
    let agent_sessions = lifecycle.install(
        "agent_sessions",
        Arc::new(
            crate::modules::agent_sessions::AgentSessionService::new(app.path().home_dir()?)
                .with_cache(app.path().app_cache_dir().ok()),
        ),
        crate::modules::agent_sessions::AgentSessionService::shutdown,
        crate::modules::agent_sessions::AgentSessionService::is_busy,
    );
    // Stop-registration names share the maintenance participant ids, and the
    // busy capability registered here is the single source both the shutdown
    // report and the maintenance admission list query.
    let manager = lifecycle.install(
        participants::SSH,
        Arc::new(Manager::with_diagnostics(
            diagnostics.clone(),
            data_dir.join("transfer-temp-files.json"),
        )),
        Manager::shutdown_all,
        |manager: &Manager| Ok(manager.is_busy()),
    );
    #[cfg(desktop)]
    let lan_transfer = lifecycle.install(
        participants::LAN_TRANSFER,
        Arc::new(LanTransferManager::with_diagnostics(
            operations.clone(),
            diagnostics.clone(),
        )),
        LanTransferManager::shutdown,
        |service: &LanTransferManager| Ok(service.status().running),
    );
    let game_room = lifecycle.install(
        participants::GAME_ROOM,
        room_events::install(
            app,
            operations.clone(),
            diagnostics.clone(),
            Arc::new(StorageActivityLog(storage.clone())),
        ),
        GameRoomManager::shutdown,
        |service: &GameRoomManager| Ok(service.status().phase != "idle"),
    );
    // Poetry workers hold their own operation leases until the real thread
    // exits (see sync::spawn_job); the stop callback only requests a
    // cooperative cancel. AI generations lease through the AiTaskGuard.
    let poetry = lifecycle.install(
        participants::POETRY,
        Arc::new(PoetryLibrary::with_diagnostics(
            data_dir,
            operations.clone(),
            diagnostics.clone(),
        )),
        PoetryLibrary::cancel_sync,
        |library: &PoetryLibrary| Ok(library.is_active()),
    );
    let translation = lifecycle.install(
        participants::TRANSLATION,
        Arc::new(crate::modules::translation::TranslationService::new(
            crate::modules::translation::TranslationService::model_root(
                &app.path().app_data_dir()?,
            ),
            operations.clone(),
        )),
        |service| {
            service.shutdown();
            #[cfg(windows)]
            crate::modules::translation::selection::native::stop();
        },
        |service: &crate::modules::translation::TranslationService| Ok(service.is_busy()),
    );
    let executor = Executor::new(
        Arc::new(StorageActivityLog(storage.clone())),
        operations.clone(),
    );
    let todo_repository = TodoRepository::with_listener(storage.clone(), {
        let app = app.clone();
        Arc::new(move |change| {
            if let Err(error) = app.emit(crate::modules::todo::events::CHANGED_EVENT, change) {
                crate::runtime_log!(
                    "Todo change event delivery failed: {}",
                    crate::error::AppError::from(error).code
                );
            }
        })
    });
    let todo_notes = Arc::new(crate::modules::todo::note_service::TodoNoteService::new(
        todo_repository.clone(),
    ));
    #[cfg(desktop)]
    let mcp = lifecycle.install(
        participants::MCP,
        crate::modules::mcp::runtime::McpRuntime::new(crate::app::registry::mcp::build(
            crate::modules::todo::mcp::TodoContext::new(
                todo_repository.clone(),
                todo_notes.clone(),
                executor.clone(),
            ),
            poetry.clone(),
            translation.clone(),
            executor.clone(),
        )?),
        crate::modules::mcp::runtime::McpRuntime::shutdown,
        crate::modules::mcp::runtime::McpRuntime::busy,
    );
    #[cfg(desktop)]
    mcp.attach(storage.clone(), diagnostics.clone(), executor.clone(), {
        let app = app.clone();
        Arc::new(move || {
            if let Err(error) = app.emit(crate::modules::mcp::STATUS_EVENT, ()) {
                crate::runtime_log!(
                    "MCP status event delivery failed: {}",
                    crate::error::AppError::from(error).code
                );
            }
        })
    })?;
    let ai_credentials = Arc::new(AiKeychain::install(app));
    let ai_tasks = lifecycle.install(
        participants::AI,
        Arc::new(AiTaskManager::new(operations.clone())),
        AiTaskManager::shutdown,
        |tasks: &AiTaskManager| Ok(tasks.is_busy()),
    );
    let ai_configuration = AiConfigurationService::new(
        AiRepository::new(storage.clone()),
        ai_credentials.clone(),
        executor.clone(),
        operations.clone(),
    );
    let recovery = ai_configuration.clone();
    if !storage.reset_is_pending() {
        tauri::async_runtime::spawn(async move {
            if let Err(error) = recovery.recover().await {
                crate::runtime_log!("AI credential recovery pending: {}", error.code);
            }
        });
    }
    let music = lifecycle.install(
        participants::MUSIC,
        crate::modules::music::MusicService::install(
            app,
            storage.clone(),
            operations.clone(),
            diagnostics.clone(),
        )?,
        crate::modules::music::MusicService::shutdown,
        crate::modules::music::MusicService::is_busy,
    );
    let backup_progress: BackupProgressEmitter = {
        let app = app.clone();
        Arc::new(move |event_name, progress| {
            let _ = app.emit(event_name, progress);
        })
    };
    let services = AppServices {
        music,
        backup_progress,
        #[cfg(target_os = "macos")]
        agent_sessions,
        translation,
        diagnostics,
        executor,
        ai_configuration,
        #[cfg(target_os = "android")]
        ai_credentials,
        #[cfg(desktop)]
        lan_repository: LanRepository::new(storage.clone()),
        host_repository: HostRepository::new(storage.clone()),
        key_repository: KeyRepository::new(storage.clone()),
        known_hosts_repository: KnownHostsRepository::new(storage.clone()),
        vault_repository: VaultRepository::new(storage.clone()),
        todo_repository,
        todo_notes,
        #[cfg(desktop)]
        mcp,
        storage,
        manager,
        #[cfg(desktop)]
        lan_transfer,
        game_room,
        poetry,
        speech: Arc::new(crate::modules::speech::SpeechService::default()),
        ai_tasks,
        lifecycle: Arc::new(lifecycle),
    };
    // The LAN runtime and its listeners are desktop-only.
    #[cfg(desktop)]
    start_lan_if_configured(&services);
    Ok(services)
}

#[cfg(desktop)]
fn start_lan_if_configured(services: &AppServices) {
    if services.storage.reset_is_pending() {
        return;
    }
    let start = || -> AppResult<()> {
        let settings = services.lan_repository.settings()?;
        if !settings.auto_start {
            return Ok(());
        }
        let shares = services.lan_repository.shared_dirs()?;
        let trusted_ips = services
            .lan_repository
            .trusted_devices()?
            .into_iter()
            .map(|device| device.ip)
            .collect();
        services.lan_transfer.start(
            settings,
            shares,
            trusted_ips,
            services.storage.db_path().to_path_buf(),
        )?;
        Ok(())
    };
    if let Err(error) = start() {
        crate::runtime_log!("failed to auto start LAN transfer: {error}");
    }
}
