use tauri::{Manager, Runtime};

#[cfg(target_os = "ios")]
tauri::ios_plugin_binding!(init_plugin_native_music);

struct NativeMusic<R: Runtime>(tauri::plugin::PluginHandle<R>);

pub fn init<R: Runtime>() -> tauri::plugin::TauriPlugin<R> {
    tauri::plugin::Builder::new("native-music")
        .setup(|app, api| {
            #[cfg(target_os = "android")]
            let handle = api.register_android_plugin("com.imehc.music", "NativeMusicPlugin")?;
            #[cfg(target_os = "ios")]
            let handle = api.register_ios_plugin(init_plugin_native_music)?;
            app.manage(NativeMusic(handle));
            Ok(())
        })
        .build()
}

pub fn call<R: Runtime, T: serde::de::DeserializeOwned>(
    app: &tauri::AppHandle<R>,
    command: &str,
    payload: impl serde::Serialize,
) -> Result<T, tauri::plugin::mobile::PluginInvokeError> {
    app.state::<NativeMusic<R>>()
        .0
        .run_mobile_plugin(command, payload)
}
