pub(crate) mod access;
pub(crate) mod commands;
pub(crate) mod handler;
mod listener;
pub(crate) mod model;
pub(crate) mod registry;
pub(crate) mod repository;
pub(crate) mod runtime;
mod server;
mod transport;
mod transport_body;

/// 轻量服务状态变化事件；载荷为空，监听方据此重读共享状态查询。
pub const STATUS_EVENT: &str = "mcp://status";

#[cfg(test)]
mod access_tests;
#[cfg(test)]
mod repository_tests;
#[cfg(test)]
mod tests;
#[cfg(test)]
mod transport_tests;
