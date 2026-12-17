//! SSH/SFTP facade. Private modules own their imports and expose only the
//! helpers used by sibling modules; application callers use this facade.

mod admission;
#[cfg(unix)]
mod agent_bridge;
#[path = "archive/archive.rs"]
mod archive;
#[path = "archive/archive_extract.rs"]
mod archive_extract;
mod auth;
mod connect_network;
mod connection_test;
mod diagnostics;
#[path = "transfer/download_archive.rs"]
mod download_archive;
#[path = "transfer/download_direct.rs"]
mod download_direct;
#[path = "transfer/download_file.rs"]
mod download_file;
mod errors;
#[path = "archive/extract.rs"]
mod extract;
mod logged_file;
mod logged_sftp;
mod manager_session;
#[path = "remote/monitor.rs"]
mod monitor;
mod operation_control;
mod path_utils;
#[path = "remote/remote_command.rs"]
mod remote_command;
#[path = "remote/remote_command_io.rs"]
mod remote_command_io;
#[path = "remote/remote_ops.rs"]
mod remote_ops;
#[path = "remote/remote_temp.rs"]
mod remote_temp;
#[cfg(any(target_os = "macos", target_os = "linux"))]
mod rsync;
mod sftp_basic;
mod sftp_connection;
#[path = "shell/shell_lifecycle.rs"]
mod shell_lifecycle;
#[path = "shell/shell_worker.rs"]
mod shell_worker;
mod temp_cleanup;
#[path = "transfer/transfer_control.rs"]
mod transfer_control;
#[path = "transfer/transfer_io.rs"]
mod transfer_io;
#[path = "transfer/transfer_models.rs"]
mod transfer_models;
#[path = "transfer/transfer_retry.rs"]
mod transfer_retry;
mod transport;
mod types;
#[path = "transfer/upload.rs"]
mod upload;
#[path = "transfer/upload_source.rs"]
mod upload_source;

pub(crate) use auth::auth_method;
pub use auth::resolve_auth_material;
pub(crate) use connection_test::test_connection;
#[cfg(any(target_os = "macos", target_os = "linux"))]
pub(crate) use rsync::run_if_requested as run_rsync_helper_if_requested;
pub use types::{AuthMaterial, DirectoryTransferMode, Manager};
pub(crate) use upload::UploadDirectoryTarget;

#[cfg(test)]
mod test_support;

#[cfg(test)]
mod fault_proxy_tests;
#[cfg(test)]
#[path = "transfer/transfer_network_tests.rs"]
mod transfer_network_tests;
