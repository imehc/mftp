pub(crate) mod bilibili;
pub mod commands;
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
