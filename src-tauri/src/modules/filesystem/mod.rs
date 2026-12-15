//! Native file dialogs with runtime `fs:scope` grants.
//!
//! Static `fs:scope` only covers well-known user directories, so external
//! volumes, network shares, or temporary directories would otherwise be
//! rejected as `PathForbidden` right after the user picked them. Performing
//! the OS dialog in Rust and granting `fs:scope` solely to paths returned by
//! that dialog keeps the OS dialog authoritative and prevents the webview from
//! self-granting arbitrary filesystem paths.

use std::path::Path;

use serde::Deserialize;
use specta::Type;
use tauri::{AppHandle, Runtime};
use tauri_plugin_dialog::{DialogExt, FilePath};
use tauri_plugin_fs::FsExt;

#[cfg(test)]
mod tests;

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FilePickDialogOptions {
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub multiple: bool,
    #[serde(default)]
    pub filter_name: Option<String>,
    #[serde(default)]
    pub extensions: Vec<String>,
}

/// Allow the fs plugin to operate on one picked path for this session.
///
/// A failure is not fatal: the static scope may already cover the path, and any
/// remaining problem must surface as the plugin's own `PathForbidden` when the
/// operation actually runs.
pub(crate) fn allow_path<R: Runtime>(app: &AppHandle<R>, path: &str) {
    // A relative path would resolve against the process working directory,
    // which no dialog ever returns.
    if path.is_empty() || !Path::new(path).is_absolute() {
        return;
    }
    let Some(scope) = app.try_fs_scope() else {
        return;
    };
    // The scope stores glob patterns; a pick with glob metacharacters cannot be
    // represented and keeps relying on the static scope.
    let _ = scope.allow_file(path);
}

fn file_path_to_string(path: FilePath) -> String {
    match path {
        FilePath::Path(path) => path.to_string_lossy().into_owned(),
        FilePath::Url(url) => url.to_string(),
    }
}

#[tauri::command]
#[specta::specta]
pub async fn filesystem_pick_files(app: AppHandle, options: FilePickDialogOptions) -> Vec<String> {
    let mut builder = app.dialog().file();
    if let Some(title) = options.title.as_deref().filter(|value| !value.is_empty()) {
        builder = builder.set_title(title);
    }
    // macOS treats "*" as a literal extension; omit native filters for all-files mode.
    let has_wildcard = options.extensions.iter().any(|ext| ext == "*");
    if !has_wildcard && !options.extensions.is_empty() {
        let filter_name = options.filter_name.as_deref().unwrap_or("Files");
        let ext_refs: Vec<&str> = options.extensions.iter().map(String::as_str).collect();
        builder = builder.add_filter(filter_name, &ext_refs);
    }
    let (tx, rx) = tokio::sync::oneshot::channel::<Vec<FilePath>>();
    if options.multiple {
        builder.pick_files(move |picked| {
            let _ = tx.send(picked.unwrap_or_default());
        });
    } else {
        builder.pick_file(move |picked| {
            let _ = tx.send(picked.into_iter().collect());
        });
    }
    let picked = rx.await.unwrap_or_default();
    picked
        .into_iter()
        .map(file_path_to_string)
        .inspect(|path| allow_path(&app, path))
        .collect()
}

#[tauri::command]
#[specta::specta]
pub async fn filesystem_save_file(
    app: AppHandle,
    title: Option<String>,
    default_path: Option<String>,
) -> Option<String> {
    let mut builder = app.dialog().file();
    if let Some(title) = title.as_deref().filter(|value| !value.is_empty()) {
        builder = builder.set_title(title);
    }
    if let Some(default_path) = default_path.as_deref().filter(|value| !value.is_empty()) {
        builder = builder.set_file_name(default_path);
    }
    let (tx, rx) = tokio::sync::oneshot::channel::<Option<FilePath>>();
    builder.save_file(move |picked| {
        let _ = tx.send(picked);
    });
    let picked = rx.await.ok().flatten().map(file_path_to_string);
    if let Some(path) = picked.as_deref() {
        allow_path(&app, path);
    }
    picked
}
