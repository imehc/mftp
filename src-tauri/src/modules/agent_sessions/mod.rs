//! Local transcript discovery, usage, retrieval and official CLI mutations, available on macOS.
#[cfg(target_os = "macos")]
mod actions;
#[cfg(target_os = "macos")]
#[path = "providers/antigravity.rs"]
mod antigravity;
#[cfg(target_os = "macos")]
#[path = "providers/antigravity_steps.rs"]
mod antigravity_steps;
#[cfg(target_os = "macos")]
mod cache;
#[cfg(target_os = "macos")]
mod cli;
#[cfg(target_os = "macos")]
#[path = "providers/codebuddy.rs"]
mod codebuddy;
pub(crate) mod commands;
#[cfg(target_os = "macos")]
mod database;
#[cfg(target_os = "macos")]
mod discovery;
#[cfg(target_os = "macos")]
#[path = "providers/gemini.rs"]
mod gemini;
#[cfg(target_os = "macos")]
mod images;
#[cfg(target_os = "macos")]
mod indexing;
#[cfg(target_os = "macos")]
mod input;
#[cfg(target_os = "macos")]
mod json;
pub(crate) mod model;
#[cfg(target_os = "macos")]
#[path = "providers/opencode.rs"]
mod opencode;
#[cfg(target_os = "macos")]
mod parser;
#[cfg(target_os = "macos")]
mod protobuf;
#[cfg(target_os = "macos")]
#[path = "providers/qoder.rs"]
mod qoder;
#[cfg(target_os = "macos")]
#[path = "providers/qoder_desktop.rs"]
mod qoder_desktop;
#[cfg(target_os = "macos")]
mod reader;
#[cfg(target_os = "macos")]
mod revision;
#[cfg(target_os = "macos")]
mod scan;
#[cfg(target_os = "macos")]
mod service;
#[cfg(target_os = "macos")]
mod sqlite_snapshot;
#[cfg(target_os = "macos")]
mod storage;
#[cfg(target_os = "macos")]
mod storage_service;
#[cfg(target_os = "macos")]
mod text;
#[cfg(target_os = "macos")]
mod transcript;
#[cfg(target_os = "macos")]
#[path = "providers/vscode.rs"]
mod vscode;

#[cfg(target_os = "macos")]
pub(crate) use service::AgentSessionService;

#[cfg(all(test, target_os = "macos"))]
mod actions_tests;
#[cfg(all(test, target_os = "macos"))]
mod storage_service_tests;

#[cfg(all(test, target_os = "macos"))]
#[path = "providers/antigravity_tests.rs"]
mod antigravity_tests;
#[cfg(all(test, target_os = "macos"))]
#[path = "providers/codebuddy_tests.rs"]
mod codebuddy_tests;
#[cfg(all(test, target_os = "macos"))]
mod expansion_tests;
#[cfg(all(test, target_os = "macos"))]
#[path = "providers/gemini_tests.rs"]
mod gemini_tests;
#[cfg(all(test, target_os = "macos"))]
mod tests;

#[cfg(all(test, target_os = "macos"))]
mod compression_session_tests;
#[cfg(all(test, target_os = "macos"))]
mod database_tests;
#[cfg(all(test, target_os = "macos"))]
mod index_tests;
#[cfg(all(test, target_os = "macos"))]
mod input_tests;
#[cfg(all(test, target_os = "macos"))]
mod sqlite_snapshot_tests;
#[cfg(all(test, target_os = "macos"))]
#[path = "providers/vscode_tests.rs"]
mod vscode_tests;
