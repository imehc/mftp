pub(crate) mod artwork_search;
pub(crate) mod assets;
pub(crate) mod assets_repo;
pub(crate) mod bilibili;
pub mod commands;
pub(crate) mod downloader;
pub(crate) mod lyrics;
pub(crate) mod lyrics_repo;
pub mod model;
pub(crate) mod repository;
pub(crate) mod schema;
mod service;
pub(crate) use service::MusicService;

pub(crate) fn invalid() -> crate::error::AppError {
    crate::error::AppError::external("music:invalid", "Invalid music request")
}

mod queue;

mod import;
mod native_inbox;

#[cfg(test)]
#[path = "assets_tests.rs"]
mod assets_tests;
