//! Bound the Unix agent socket too: libssh2's session timeout only covers TCP.
use super::operation_control::POLL;
use super::transport::Transport;
use crate::error::{AppError, AppResult, CustomErrorCode};
use std::io::{Read, Write};
use std::os::unix::fs::DirBuilderExt;
use std::os::unix::net::{UnixListener, UnixStream};
use std::path::{Path, PathBuf};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc,
};
use std::thread::JoinHandle;

struct Bridge {
    directory: PathBuf,
    stop: Arc<AtomicBool>,
    worker: Option<JoinHandle<()>>,
}

impl Bridge {
    fn start(upstream: PathBuf, transport: Transport) -> AppResult<Self> {
        let directory =
            std::env::temp_dir().join(format!("mftp-a-{}", uuid::Uuid::new_v4().simple()));
        std::fs::DirBuilder::new().mode(0o700).create(&directory)?;
        let mut bridge = Self {
            directory,
            stop: Arc::new(AtomicBool::new(false)),
            worker: None,
        };
        let listener = UnixListener::bind(bridge.path())?;
        listener.set_nonblocking(true)?;
        let stop = bridge.stop.clone();
        bridge.worker = Some(
            std::thread::Builder::new()
                .name("ssh-agent-relay".into())
                .spawn(move || {
                    // No protocol payload is logged or retained beyond the bounded buffers.
                    let _ = relay(listener, &upstream, &transport, &stop);
                })?,
        );
        Ok(bridge)
    }

    fn path(&self) -> PathBuf {
        self.directory.join("s")
    }
}

impl Drop for Bridge {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
        if let Some(worker) = self.worker.take() {
            let _ = worker.join();
        }
        let _ = std::fs::remove_file(self.path());
        let _ = std::fs::remove_dir(&self.directory);
    }
}

fn relay(
    listener: UnixListener,
    upstream: &Path,
    transport: &Transport,
    stop: &AtomicBool,
) -> AppResult<()> {
    let mut client = loop {
        transport.check()?;
        if stop.load(Ordering::SeqCst) {
            return Ok(());
        }
        match listener.accept() {
            Ok((client, _)) => break client,
            Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                std::thread::sleep(POLL)
            }
            Err(error) => return Err(error.into()),
        }
    };
    client.set_nonblocking(true)?;
    let mut agent = tauri::async_runtime::block_on(async {
        let connect = tokio::net::UnixStream::connect(upstream);
        tokio::pin!(connect);
        loop {
            transport.check()?;
            if stop.load(Ordering::SeqCst) {
                return Err(AppError::custom(CustomErrorCode::SftpTransferCancelled));
            }
            tokio::select! {
                result = &mut connect => return Ok::<_, AppError>(result?.into_std()?),
                _ = tokio::time::sleep(POLL) => {},
            }
        }
    })?;
    let mut request = Buffer::default();
    let mut response = Buffer::default();
    while !stop.load(Ordering::SeqCst) {
        transport.check()?;
        if !request.forward(&mut client, &mut agent)?
            || !response.forward(&mut agent, &mut client)?
        {
            break;
        }
        std::thread::sleep(POLL);
    }
    Ok(())
}

#[derive(Default)]
struct Buffer {
    bytes: Vec<u8>,
    sent: usize,
}

impl Buffer {
    fn forward(
        &mut self,
        source: &mut UnixStream,
        target: &mut UnixStream,
    ) -> std::io::Result<bool> {
        if self.bytes.is_empty() {
            let mut bytes = [0; 8192];
            match source.read(&mut bytes) {
                Ok(0) => return Ok(false),
                Ok(count) => self.bytes.extend_from_slice(&bytes[..count]),
                Err(error)
                    if matches!(
                        error.kind(),
                        std::io::ErrorKind::WouldBlock | std::io::ErrorKind::Interrupted
                    ) =>
                {
                    return Ok(true)
                }
                Err(error) => return Err(error),
            }
        }
        match target.write(&self.bytes[self.sent..]) {
            Ok(0) => return Ok(false),
            Ok(count) => self.sent += count,
            Err(error)
                if matches!(
                    error.kind(),
                    std::io::ErrorKind::WouldBlock | std::io::ErrorKind::Interrupted
                ) => {}
            Err(error) => return Err(error),
        }
        if self.sent == self.bytes.len() {
            self.bytes.clear();
            self.sent = 0;
        }
        Ok(true)
    }
}

pub(super) fn authenticate(
    session: &ssh2::Session,
    username: &str,
    transport: &Transport,
) -> AppResult<()> {
    let path = std::env::var_os("SSH_AUTH_SOCK")
        .ok_or_else(|| AppError::custom(CustomErrorCode::SshNoAuthMethod))?;
    let bridge = Bridge::start(PathBuf::from(path), transport.clone())?;
    let mut agent = session.agent()?;
    agent.set_identity_path(&bridge.path())?;
    super::diagnostics::call(
        "ssh.agentConnect",
        serde_json::json!({}),
        || agent.connect(),
        super::diagnostics::unit,
    )?;
    super::diagnostics::call(
        "ssh.agentIdentities",
        serde_json::json!({}),
        || agent.list_identities(),
        super::diagnostics::unit,
    )?;
    transport.check()?;
    let identities = agent.identities()?;
    let identity = identities
        .first()
        .ok_or_else(|| AppError::custom(CustomErrorCode::SshNoAuthMethod))?;
    super::diagnostics::call(
        "ssh.authenticate",
        serde_json::json!({"method":"agent","username":username}),
        || agent.userauth(username, identity),
        super::diagnostics::unit,
    )?;
    transport.check()
}

#[cfg(test)]
#[path = "agent_bridge_tests.rs"]
mod tests;
