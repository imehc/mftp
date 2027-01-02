//! Compile-time module catalog. The command paths are collected exactly once.

#[cfg(desktop)]
pub(crate) mod mcp;

#[cfg(desktop)]
use crate::modules::lan_transfer;
#[cfg(any(target_os = "android", test))]
use crate::modules::updater;
use crate::modules::{
    ai, diagnostics, filesystem, fonts, game_room, hosts, keys, maintenance, music, poetry, speech,
    ssh, todo, translation, vault,
};
use crate::{error, models};
use tauri_specta::{collect_commands, Builder};

macro_rules! collect_module_commands {
    ($([$($($command:ident)::+),* $(,)?]),* $(,)?) => {
        collect_commands![$($($($command)::+,)*)*]
    };
}

macro_rules! define_registry {
    ($($module:literal => { commands: [$($($command:ident)::+),* $(,)?], types: [$($extra:ty),* $(,)?] $(,)? }),* $(,)?) => {
        pub(crate) fn specta_builder() -> Builder<tauri::Wry> {
            let builder = Builder::<tauri::Wry>::new();
            $($(let builder = builder.typ::<$extra>();)*)*
            // tauri-specta replaces previous commands instead of appending them.
            builder.commands(collect_module_commands![$([$($($command)::+),*]),*])
        }

        #[cfg(test)]
        pub(super) fn module_commands() -> Vec<(&'static str, Vec<&'static str>)> {
            vec![$(($module, vec![$(stringify!($($command)::+)),*])),*]
        }
    };
}

macro_rules! common_modules {
    ($next:ident, $($platform:tt)*) => {
        $next! {
            "core" => { commands: [], types: [error::CustomErrorCode, crate::app::desktop_window::WindowChromeFullscreen] },
            "translation" => {
                commands: [translation::commands::translation_snapshot, translation::commands::translation_select,
                    translation::commands::translation_download, translation::commands::translation_remove,
                    translation::commands::translation_run, translation::commands::translation_cancel, translation::history_commands::translation_preferences, translation::history_commands::translation_preferences_save, translation::history_commands::translation_history, translation::history_commands::translation_history_delete, translation::history_commands::translation_history_clear],
                types: [translation::model::TranslationOutput],
            },
            "speech" => {
                commands: [speech::commands::speech_catalog, speech::commands::speech_snapshot, speech::commands::speech_start, speech::commands::speech_control, speech::commands::speech_stop],
                types: [speech::model::SpeechSnapshot],
            },
            "diagnostics" => { commands: [diagnostics::diagnostics_snapshot, diagnostics::diagnostics_clear, diagnostics::logs_page, diagnostics::logs_directory, diagnostics::logs_files, diagnostics::logs_usage, diagnostics::logs_clear, diagnostics::logs_detail, diagnostics::logs_open_directory], types: [crate::core::logging::LogReadProgress] },
            "ai" => {
                commands: [
                    ai::configuration::commands::ai_configuration_get,
                    ai::configuration::commands::ai_provider_create,
                    ai::configuration::commands::ai_provider_update,
                    ai::configuration::commands::ai_provider_delete,
                    ai::configuration::commands::ai_key_save,
                    ai::configuration::commands::ai_key_delete,
                    ai::configuration::commands::ai_model_save,
                    ai::configuration::commands::ai_model_delete,
                    ai::configuration::commands::ai_provider_activate,
                    ai::configuration::commands::ai_provider_select,
                    ai::configuration::commands::ai_model_switch,
                    ai::configuration::commands::ai_streaming_update,
                    ai::configuration::commands::ai_provider_test,
                    ai::configuration::commands::ai_provider_test_streaming,
                ],
                types: [
                    ai::completion::AiStreamEvent,
                    ai::completion::AiProviderErrorCode,
                    ai::completion::AiRunOutcome,
                    ai::completion::AiTimeoutStage,
                    ai::completion::AiOutputPolicy,
                ],
            },
            "hosts" => {
                commands: [
                    hosts::commands::hosts_list,
                    hosts::commands::host_get,
                    hosts::commands::host_create,
                    hosts::commands::host_update,
                    hosts::commands::host_delete,
                    hosts::commands::hosts_reorder,
                ],
                types: [],
            },
            "keys" => {
                commands: [
                    keys::commands::keys_list,
                    keys::commands::key_import,
                    keys::commands::key_delete,
                ],
                types: [],
            },
            "maintenance" => {
                commands: [
                    maintenance::activity::activity_logs,
                    maintenance::activity::activity_logs_clear,
                    maintenance::activity::activity_log_delete,
                ],
                types: [],
            },
            "ssh" => {
                commands: [
                    ssh::commands::ssh_connect,
                    ssh::commands::ssh_test_connection,
                    ssh::commands::ssh_open_shell,
                    ssh::commands::ssh_write,
                    ssh::commands::ssh_resize,
                    ssh::commands::ssh_disconnect,
                    ssh::commands::ssh_system_stats,
                    ssh::commands::ssh_known_hosts_list,
                    ssh::commands::ssh_known_host_trust,
                    ssh::commands::ssh_known_host_delete,
                ],
                types: [
                    ssh::RsyncStatus,
                    ssh::RsyncToolStatus,
                    ssh::RsyncCapabilities,
                    ssh::RsyncDirection,
                ],
            },
            "sftp" => {
                commands: [
                    ssh::commands::sftp_home,
                    ssh::commands::sftp_start_dir,
                    ssh::commands::sftp_list,
                    ssh::commands::sftp_info,
                    ssh::commands::sftp_mkdir,
                    ssh::commands::sftp_rename,
                    ssh::commands::sftp_delete,
                    ssh::commands::sftp_download,
                    ssh::commands::sftp_upload,
                    ssh::commands::sftp_exists,
                    ssh::commands::sftp_upload_dir,
                    ssh::commands::sftp_download_dir,
                    ssh::commands::sftp_transfer_states,
                    ssh::commands::sftp_cancel_transfer,
                    ssh::commands::sftp_pause_transfer,
                    ssh::commands::sftp_resume_transfer,
                    ssh::commands::sftp_reset_connection,
                    ssh::commands::sftp_extract,
                ],
                types: [models::TransferProgress, models::TransferControlSnapshot],
            },

            "game_room" => {
                commands: [
                    game_room::commands::game_room_status,
                    game_room::commands::game_room_create,
                    game_room::commands::game_room_join,
                    game_room::commands::game_room_discover,
                    game_room::commands::game_room_send,
                    game_room::commands::game_room_leave,
                    game_room::commands::game_party_status,
                    game_room::commands::game_party_create,
                    game_room::commands::game_party_join,
                    game_room::commands::game_party_resume,
                    game_room::commands::game_party_send,
                ],
                types: [
                    game_room::GameRoomPeerEvent,
                    game_room::GameRoomClosedEvent,
                    game_room::GameRoomMessageEvent,
                    game_room::GamePartyEvent,
                ],
            },
            "vault" => {
                commands: [
                    vault::commands::vault_entries_list,
                    vault::commands::vault_entry_create,
                    vault::commands::vault_entry_update,
                    vault::commands::vault_entry_delete,
                    vault::commands::vault_entries_reorder,
                ],
                types: [],
            },
            "todo" => {
                commands: [
                    todo::commands::todo_items_list,
                    todo::commands::todo_item_create,
                    todo::commands::todo_item_update,
                    todo::commands::todo_item_delete,
                    todo::note_commands::todo_note_details,
                    todo::note_commands::todo_note_summaries,
                    todo::note_commands::todo_note_draft_begin,
                    todo::note_commands::todo_note_draft_close,
                    todo::note_commands::todo_note_clipboard_read,
                    todo::note_commands::todo_note_image_import,
                    todo::note_commands::todo_note_image_read,
                    todo::note_commands::todo_note_image_copy,
                    todo::note_commands::todo_note_save,
                    todo::note_commands::todo_item_set_completed,
                    todo::note_commands::todo_item_set_abandoned,
                ],
                types: [todo::events::TodoChanged],
            },
            "export" => {
                commands: [
                    maintenance::export::data_export,
                    maintenance::export::data_inspect,
                    maintenance::export::data_import,
                ],
                types: [models::BackupProgress],
            },
            "data" => {
                commands: [
                    maintenance::data::app_data_usage,
                    maintenance::data::app_data_clear,
                    maintenance::data::app_data_reset,
                    maintenance::reset::app_data_reset_status,
                    maintenance::reset::app_data_reset_resume,
                    maintenance::reset::app_data_reset_finish,
                ],
                types: [models::AppDataUsageProgress],
            },
            "music" => {
                commands: [music::commands::music_search, music::commands::music_recommendations,
                    music::commands::music_parts, music::commands::music_library,
                    music::commands::music_library_update, music::commands::music_downloads,
                    music::commands::music_download, music::commands::music_download_cancel,
                    music::commands::music_download_rename,
                    music::commands::music_download_update_metadata,
                    music::commands::music_download_artwork,
                    music::commands::music_artwork_search,
                    music::commands::music_download_delete,
                    music::commands::music_download_delete_many,
                    music::commands::music_lyrics_get,
                    music::commands::music_lyrics_search,
                    music::commands::music_lyrics_auto_match,
                    music::commands::music_lyrics_save,
                    music::commands::music_lyrics_delete,
                    music::commands::music_snapshot,
                    music::commands::music_control, music::commands::music_enqueue],
                types: [music::model::MusicProgress, music::model::MusicDownloadEvent],
            },
            "poetry" => {
                commands: [
                    poetry::commands::poetry_collections,
                    poetry::commands::poetry_sync_check,
                    poetry::commands::poetry_sync_start,
                    poetry::commands::poetry_sync_import_local,
                    poetry::commands::poetry_sync_cancel,
                    poetry::commands::poetry_collection_delete,
                    poetry::commands::poetry_content_index_build,
                    poetry::commands::poetry_content_index_status,
                    poetry::commands::poetry_browse,
                    poetry::commands::poetry_poem,
                    poetry::commands::poetry_search,
                    poetry::commands::poetry_authors,
                    poetry::commands::poetry_daily,
                    poetry::commands::poetry_random,
                    poetry::commands::poetry_annotations_install,
                    poetry::commands::poetry_annotations_status,
                    poetry::commands::poetry_annotations_delete,
                    poetry::commands::poetry_translation_pack_import,
                    poetry::commands::poetry_translation_packs,
                    poetry::commands::poetry_translation_pack_delete,
                    poetry::commands::list_poetry_pack_translations,
                    poetry::commands::list_poetry_translations,
                    poetry::commands::generate_poetry_translation,
                    poetry::commands::cancel_poetry_translation,
                    poetry::commands::update_poetry_translation,
                    poetry::commands::delete_poetry_translation,
                ],
                types: [poetry::model::PoetrySyncProgress, poetry::model::PoetryTranslationStreamEvent],
            },
            "filesystem" => {
                commands: [
                    filesystem::filesystem_pick_files,
                    filesystem::filesystem_save_file,
                ],
                types: [],
            },
            "fonts" => {
                commands: [
                    fonts::cjk_font_status,
                    fonts::cjk_font_load,
                ],
                types: [],
            },
            $($platform)*
        }
    };
}

#[cfg(desktop)]
macro_rules! lan_module {
    ($next:ident, $($modules:tt)*) => {
        $next! { $($modules)*
            "lan_transfer" => {
                commands: [
                    lan_transfer::commands::lan_transfer_settings,
                    lan_transfer::commands::lan_transfer_save_settings,
                    lan_transfer::commands::lan_transfer_status,
                    lan_transfer::commands::lan_transfer_network_addresses,
                    lan_transfer::commands::lan_transfer_discover_devices,
                    lan_transfer::commands::lan_transfer_connected_devices,
                    lan_transfer::commands::lan_transfer_pending_auth_requests,
                    lan_transfer::commands::lan_transfer_approve_auth_request,
                    lan_transfer::commands::lan_transfer_reject_auth_request,
                    lan_transfer::commands::lan_transfer_disconnect_device,
                    lan_transfer::commands::lan_transfer_tasks,
                    lan_transfer::commands::lan_transfer_cancel_task,
                    lan_transfer::commands::lan_transfer_start,
                    lan_transfer::commands::lan_transfer_stop,
                    lan_transfer::commands::lan_transfer_shared_dirs,
                    lan_transfer::commands::lan_transfer_add_shared_dir,
                    lan_transfer::commands::lan_transfer_delete_shared_dir,
                    lan_transfer::commands::lan_transfer_trusted_devices,
                    lan_transfer::commands::lan_transfer_add_trusted_device,
                    lan_transfer::commands::lan_transfer_delete_trusted_device,
                    lan_transfer::commands::lan_transfer_sync_appearance,
                ],
                types: [],
            },

        }
    };
}

#[cfg(any(mobile, test))]
macro_rules! mobile_export_module {
    ($next:ident, $($modules:tt)*) => {
        $next! { $($modules)*
            "mobile_navigation" => { commands: [crate::app::mobile_navigation::mobile_navigation_configure], types: [] },
        }
    };
}

#[cfg(any(target_os = "macos", target_os = "linux"))]
macro_rules! rsync_module {
    ($next:ident, $($modules:tt)*) => {
        $next! { $($modules)*
            "rsync" => {
                commands: [
                    ssh::commands::rsync_local_status,
                    ssh::commands::rsync_capabilities,
                    ssh::commands::rsync_preview,
                    ssh::commands::rsync_transfer,
                ],
                types: [],
            },
        }
    };
}

#[cfg(any(target_os = "macos", target_os = "linux"))]
macro_rules! add_rsync { ($($modules:tt)*) => { rsync_module!(add_mcp, $($modules)*); }; }
#[cfg(not(any(target_os = "macos", target_os = "linux")))]
macro_rules! add_rsync { ($($modules:tt)*) => { add_mcp!($($modules)*); }; }

#[cfg(desktop)]
macro_rules! mcp_module {
    ($next:ident, $($modules:tt)*) => {
        $next! { $($modules)*
            "mcp" => {
                commands: [crate::modules::mcp::commands::mcp_module_catalog,
                    crate::modules::mcp::commands::mcp_status, crate::modules::mcp::commands::mcp_snapshot,
                    crate::modules::mcp::commands::mcp_configure,
                    crate::modules::mcp::commands::mcp_start, crate::modules::mcp::commands::mcp_stop,
                    crate::modules::mcp::commands::mcp_credential_create, crate::modules::mcp::commands::mcp_credential_update,
                    crate::modules::mcp::commands::mcp_credential_rotate, crate::modules::mcp::commands::mcp_credential_revoke,
                    crate::modules::mcp::commands::mcp_module_set_enabled],
                types: [],
            },
        }
    };
}

#[cfg(desktop)]
macro_rules! add_mcp { ($($modules:tt)*) => { mcp_module!(add_lan, $($modules)*); }; }
#[cfg(mobile)]
macro_rules! add_mcp { ($($modules:tt)*) => { add_lan!($($modules)*); }; }

// Filter complete command groups before Specta/Tauri expand the command list.
#[cfg(desktop)]
macro_rules! add_lan { ($($modules:tt)*) => { lan_module!(add_mobile, $($modules)*); }; }
#[cfg(mobile)]
macro_rules! add_lan { ($($modules:tt)*) => { add_mobile!($($modules)*); }; }
#[cfg(any(target_os = "android", test))]
macro_rules! android_updater_module {
    ($next:ident, $($modules:tt)*) => {
        $next! { $($modules)*
            "updater" => {
                commands: [
                    updater::android_update_check,
                    updater::android_update_download,
                    updater::android_update_cancel,
                    updater::android_update_discard,
                    updater::android_update_install,
                    updater::android_update_open_install_settings,
                ],
                types: [
                    updater::AndroidUpdateInfo,
                    updater::AndroidUpdateDownload,
                    updater::AndroidUpdateInstall,
                    updater::AndroidUpdateProgress,
                    updater::AndroidUpdateDownloadInput,
                ],
            },
        }
    };
}

#[cfg(target_os = "android")]
macro_rules! add_mobile { ($($modules:tt)*) => { mobile_export_module!(add_android_updater, $($modules)*); }; }
#[cfg(target_os = "android")]
macro_rules! add_android_updater { ($($modules:tt)*) => { android_updater_module!(define_registry, $($modules)*); }; }
#[cfg(all(mobile, not(target_os = "android")))]
macro_rules! add_mobile { ($($modules:tt)*) => { mobile_export_module!(define_registry, $($modules)*); }; }
#[cfg(desktop)]
macro_rules! add_mobile { ($($modules:tt)*) => { add_agent_sessions!($($modules)*); }; }

#[cfg(any(target_os = "macos", windows, all(desktop, test)))]
macro_rules! selection_module { ($next:ident, $($modules:tt)*) => { $next! { $($modules)*
            "selection_translation" => {
                commands: [translation::selection::selection_action,translation::selection::selection_status,translation::selection::selection_current],
                types: [],
            },
 } }; }
#[cfg(any(target_os = "macos", all(desktop, test)))]
macro_rules! agent_sessions_module {
    ($next:ident, $($modules:tt)*) => {
        $next! { $($modules)*
            "agent_sessions" => {
                commands: [crate::modules::agent_sessions::commands::agent_sessions_snapshot,
                    crate::modules::agent_sessions::commands::agent_sessions_clear_cache,
                    crate::modules::agent_sessions::commands::agent_sessions_query,
                    crate::modules::agent_sessions::commands::agent_session_detail,
                    crate::modules::agent_sessions::commands::agent_sessions_cancel,
                    crate::modules::agent_sessions::commands::agent_session_image,
                    crate::modules::agent_sessions::commands::agent_sessions_storage,
                    crate::modules::agent_sessions::commands::agent_session_mutate],
                types: [
                    crate::modules::agent_sessions::model::AgentSessionScanProgress,
                    crate::modules::agent_sessions::model::AgentSessionQueryProgress,
                ],
            },
        }
    };
}
#[cfg(target_os = "macos")]
macro_rules! add_agent_sessions { ($($modules:tt)*) => { selection_module!(add_macos_sessions, $($modules)*); }; }
#[cfg(target_os = "macos")]
macro_rules! add_macos_sessions { ($($modules:tt)*) => { agent_sessions_module!(define_registry, $($modules)*); }; }
#[cfg(windows)]
macro_rules! add_agent_sessions { ($($modules:tt)*) => { selection_module!(define_registry, $($modules)*); }; }
#[cfg(all(desktop, not(any(target_os = "macos", windows))))]
macro_rules! add_agent_sessions { ($($modules:tt)*) => { define_registry!($($modules)*); }; }

common_modules!(add_rsync,);

#[cfg(test)]
pub(crate) mod tests;
