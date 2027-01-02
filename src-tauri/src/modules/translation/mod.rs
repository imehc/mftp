mod catalog;
pub(crate) mod commands;
mod device;
mod direction;
mod download;
mod files;
pub(crate) mod history_commands;
#[cfg(desktop)]
pub(crate) mod mcp;
pub(crate) mod model;
pub(crate) mod preferences;
#[cfg(any(target_os = "macos", windows, all(desktop, test)))]
pub(crate) mod selection;
mod service;
pub(crate) use service::TranslationService;

#[cfg(test)]
mod tests;

#[cfg(test)]
mod preferences_tests;
