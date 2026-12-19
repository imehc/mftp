pub(crate) mod assets;
pub mod commands;
pub(crate) mod lyrics;
pub mod model;
pub(crate) mod repository;
pub(crate) mod schema;
mod service;
pub(crate) mod source;

pub(crate) use assets::{artwork_search, downloader, repo as assets_repo};
pub(crate) use lyrics::repo as lyrics_repo;
pub(crate) use service::MusicService;
pub(crate) use source as bilibili;

pub(crate) fn invalid() -> crate::error::AppError {
    crate::error::AppError::external("music:invalid", "Invalid music request")
}
