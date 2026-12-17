use super::*;
use std::collections::BTreeSet;
use std::path::Path;
use std::sync::Mutex;
use tauri_specta::{BuilderConfiguration, LanguageExt};

mod common_only {
    use super::super::*;
    // Exercise the common platform expansion on the host.
    common_modules!(define_registry,);
}

#[test]
fn common_platform_catalog_keeps_every_common_command() {
    let expected: Vec<_> = include_str!("command_baseline.txt")
        .lines()
        .filter_map(|line| line.strip_prefix("common "))
        .collect();
    let actual: Vec<_> = common_only::module_commands()
        .into_iter()
        .flat_map(|(_, commands)| commands)
        .map(|path| path.rsplit("::").next().unwrap().trim())
        .collect();
    assert_eq!(actual, expected);
    let captured = Mutex::new(None);
    common_only::specta_builder()
        .export(Capture(&captured), Path::new("unused"))
        .unwrap();
    let config = captured.into_inner().unwrap().unwrap();
    assert_eq!(
        config
            .commands
            .iter()
            .map(|command| command.name().as_ref())
            .collect::<Vec<_>>(),
        expected
    );
}

struct Capture<'a>(&'a Mutex<Option<BuilderConfiguration>>);
impl LanguageExt for Capture<'_> {
    type Error = std::io::Error;
    fn export(self, config: &BuilderConfiguration, _: &Path) -> Result<(), Self::Error> {
        *self.0.lock().unwrap() = Some(config.clone());
        Ok(())
    }
}

#[test]
fn registered_commands_match_platform_baseline_without_duplicates() {
    let actual: Vec<_> = module_commands()
        .into_iter()
        .flat_map(|(_, commands)| commands)
        .map(|path| path.rsplit("::").next().unwrap().trim())
        .collect();
    let expected: Vec<_> = include_str!("command_baseline.txt")
        .lines()
        .filter(|line| !line.starts_with('#'))
        .filter_map(|line| {
            let (platform, name) = line.split_once(' ')?;
            match platform {
                "common" => true,
                "desktop" => cfg!(desktop),
                "android" => cfg!(target_os = "android"),
                "macos,linux" => cfg!(any(target_os = "macos", target_os = "linux")),
                "macos" => cfg!(target_os = "macos"),
                "macos,windows" => cfg!(any(target_os = "macos", target_os = "windows")),
                "mobile" => cfg!(mobile),
                _ => panic!("unknown platform group: {platform}"),
            }
            .then_some(name)
        })
        .collect();
    assert_eq!(actual, expected);
    assert_eq!(actual.len(), actual.iter().collect::<BTreeSet<_>>().len());
    let captured = Mutex::new(None);
    specta_builder()
        .export(Capture(&captured), Path::new("unused"))
        .unwrap();
    let config = captured.into_inner().unwrap().unwrap();
    assert_eq!(
        config
            .commands
            .iter()
            .map(|command| command.name().as_ref())
            .collect::<Vec<_>>(),
        expected
    );
}

#[test]
fn event_only_types_are_still_exported() {
    let output = std::env::temp_dir().join(format!("mftp-registry-{}.ts", uuid::Uuid::new_v4()));
    specta_builder()
        .export(specta_typescript::Typescript::default(), &output)
        .unwrap();
    let bindings = std::fs::read_to_string(&output).unwrap();
    std::fs::remove_file(output).unwrap();
    for retired in [
        "aiConnectionGet:",
        "aiConnectionSave:",
        "aiConnectionClearKey:",
        "aiConnectionTest:",
        "export type AiConnection =",
        "export type AiConnectionInput =",
    ] {
        assert!(!bindings.contains(retired), "retired IPC: {retired}");
    }
    for name in [
        "CustomErrorCode",
        "AiProviderTestReport",
        "AiProviderTestMode",
        "AiProviderTestStatus",
        "AiTestReasoningEvidence",
        "AiProviderTargetInput",
        "AiProviderSelectionInput",
        "AiModelSwitchInput",
        "AiStreamingUpdateInput",
        "AiConfigurationView",
        "AiProviderCreateInput",
        "AiKeySaveInput",
        "AiKeyState",
        "AiStreamEvent",
        "AiStreamEventPayload",
        "AiCompletionDiagnostics",
        "AiProviderErrorCode",
        "AiRunOutcome",
        "AiTimeoutStage",
        "AiOutputPolicy",
        "TransferProgress",
        "PoetrySyncProgress",
        "PoetryTranslationStreamEvent",
        "GameRoomPeerEvent",
        "GameRoomClosedEvent",
        "GameRoomMessageEvent",
        "GameRoomClosedReason",
    ] {
        assert!(
            bindings.contains(&format!("export type {name} =")),
            "{name}"
        );
    }
    assert!(!bindings.contains("export type Bt"));
    assert!(!bindings.contains("btProbe:"));
    for name in [
        "aiProviderActivate",
        "aiProviderSelect",
        "aiModelSwitch",
        "aiStreamingUpdate",
        "aiProviderTest",
        "aiProviderTestStreaming",
        "aiConfigurationGet",
        "aiProviderCreate",
        "aiProviderUpdate",
        "aiProviderDelete",
        "aiKeySave",
        "aiKeyDelete",
        "aiModelSave",
        "aiModelDelete",
        "todoItemCreate",
        "todoItemUpdate",
        "todoItemDelete",
        "sftpMkdir",
        "sshConnect",
    ] {
        assert!(bindings.contains(&format!("{name}:")), "{name}");
    }
}

#[test]
#[cfg(desktop)]
fn grouped_catalog_preserves_the_handler_and_argument_extraction() {
    use tauri::test::{get_ipc_response, mock_builder, mock_context, noop_assets, INVOKE_KEY};
    #[tauri::command]
    #[specta::specta]
    fn add_one(input: i32) -> crate::error::AppResult<i32> {
        Ok(input + 1)
    }
    #[tauri::command]
    #[specta::specta]
    fn echo(input: String) -> crate::error::AppResult<String> {
        Ok(input)
    }

    // The production flattening pattern must deliver both groups in one handler.
    let builder = Builder::<tauri::test::MockRuntime>::new()
        .commands(collect_module_commands![[add_one], [echo]]);
    let app = mock_builder()
        .invoke_handler(builder.invoke_handler())
        .build(mock_context(noop_assets()))
        .unwrap();
    let webview = tauri::WebviewWindowBuilder::new(&app, "main", Default::default())
        .build()
        .unwrap();
    for (cmd, input, expected) in [
        ("add_one", serde_json::json!(41), serde_json::json!(42)),
        (
            "echo",
            serde_json::json!("preserved"),
            serde_json::json!("preserved"),
        ),
    ] {
        let result = get_ipc_response(
            &webview,
            tauri::webview::InvokeRequest {
                cmd: cmd.into(),
                callback: tauri::ipc::CallbackFn(0),
                error: tauri::ipc::CallbackFn(1),
                url: if cfg!(windows) {
                    "http://tauri.localhost"
                } else {
                    "tauri://localhost"
                }
                .parse()
                .unwrap(),
                body: tauri::ipc::InvokeBody::Json(serde_json::json!({ "input": input })),
                headers: Default::default(),
                invoke_key: INVOKE_KEY.into(),
            },
        )
        .unwrap()
        .deserialize::<serde_json::Value>()
        .unwrap();
        assert_eq!(result, expected);
    }
}

#[cfg(desktop)]
pub(crate) mod full_contract {
    use super::super::*;
    macro_rules! full_lan { ($($modules:tt)*) => { lan_module!(full_mobile, $($modules)*); }; }
    macro_rules! full_mobile { ($($modules:tt)*) => { mobile_export_module!(full_android_updater, $($modules)*); }; }
    macro_rules! full_android_updater { ($($modules:tt)*) => { android_updater_module!(full_selection, $($modules)*); }; }
    macro_rules! full_selection { ($($modules:tt)*) => { selection_module!(full_agent_sessions, $($modules)*); }; }
    macro_rules! full_agent_sessions { ($($modules:tt)*) => { agent_sessions_module!(define_registry, $($modules)*); }; }
    macro_rules! full_mcp { ($($modules:tt)*) => { mcp_module!(full_lan, $($modules)*); }; }
    #[cfg(any(target_os = "macos", target_os = "linux"))]
    macro_rules! full_rsync { ($($modules:tt)*) => { rsync_module!(full_mcp, $($modules)*); }; }
    #[cfg(not(any(target_os = "macos", target_os = "linux")))]
    macro_rules! full_rsync { ($($modules:tt)*) => { full_mcp!($($modules)*); }; }
    common_modules!(full_rsync,);

    #[test]
    fn full_developer_contract_covers_all_platforms() {
        let names: Vec<_> = module_commands()
            .into_iter()
            .flat_map(|(_, commands)| commands)
            .map(|path| path.rsplit("::").next().unwrap().trim())
            .collect();
        let expected: Vec<_> = include_str!("command_baseline.txt")
            .lines()
            .filter(|line| !line.starts_with('#'))
            .filter_map(|line| line.split_once(' '))
            .filter(|(platform, _)| {
                *platform != "macos,linux" || cfg!(any(target_os = "macos", target_os = "linux"))
            })
            .map(|(_, name)| name)
            .collect();
        assert_eq!(names, expected);
    }

    #[test]
    fn developer_bindings_always_include_macos_session_contract() {
        let output =
            std::env::temp_dir().join(format!("mftp-full-contract-{}.ts", uuid::Uuid::new_v4()));
        specta_builder()
            .export(specta_typescript::Typescript::default(), &output)
            .unwrap();
        let bindings = std::fs::read_to_string(&output).unwrap();
        std::fs::remove_file(output).unwrap();
        for name in [
            "agentSessionsSnapshot",
            "agentSessionsQuery",
            "agentSessionDetail",
            "agentSessionsCancel",
            "agentSessionImage",
            "agentSessionsStorage",
        ] {
            assert!(
                bindings.contains(&format!("{name}:")),
                "missing macOS command: {name}"
            );
        }
        for name in [
            "SessionAgent",
            "SessionRole",
            "AgentSessionSummary",
            "AgentSessionQuery",
            "AgentSessionPage",
            "AgentSessionDetail",
            "AgentSessionImagePayload",
            "AgentSessionsSnapshot",
            "AgentSessionStorage",
        ] {
            assert!(
                bindings.contains(&format!("export type {name} =")),
                "missing macOS type: {name}"
            );
        }
    }
}

#[cfg(desktop)]
mod mobile_catalogs {
    use super::super::*;

    mod ios {
        use super::*;
        macro_rules! finish { ($($modules:tt)*) => { mobile_export_module!(define_registry, $($modules)*); }; }
        common_modules!(finish,);
    }

    mod android {
        use super::*;
        macro_rules! finish_android { ($($modules:tt)*) => { android_updater_module!(define_registry, $($modules)*); }; }
        macro_rules! finish { ($($modules:tt)*) => { mobile_export_module!(finish_android, $($modules)*); }; }
        common_modules!(finish,);
    }

    #[test]
    fn mobile_command_compositions_match_their_baselines() {
        for (android, groups, builder) in [
            (false, ios::module_commands(), ios::specta_builder()),
            (true, android::module_commands(), android::specta_builder()),
        ] {
            let actual: Vec<_> = groups
                .into_iter()
                .flat_map(|(_, commands)| commands)
                .map(|path| path.rsplit("::").next().unwrap().trim())
                .collect();
            let expected: Vec<_> = include_str!("command_baseline.txt")
                .lines()
                .filter_map(|line| line.split_once(' '))
                .filter(|(group, _)| {
                    *group == "common" || *group == "mobile" || (android && *group == "android")
                })
                .map(|(_, name)| name)
                .collect();
            assert_eq!(actual, expected);
            let captured = std::sync::Mutex::new(None);
            builder
                .export(super::Capture(&captured), std::path::Path::new("unused"))
                .unwrap();
            assert_eq!(
                captured.into_inner().unwrap().unwrap().commands.len(),
                expected.len()
            );
        }
    }
}
