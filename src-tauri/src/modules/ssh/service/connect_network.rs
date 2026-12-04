use super::diagnostics::{call, unit};
use super::operation_control::POLL;
use super::transport::Transport;
use crate::error::{AppError, AppResult};
use serde_json::json;
use std::net::{IpAddr, SocketAddr, TcpStream, ToSocketAddrs};
use std::sync::{
    atomic::{AtomicUsize, Ordering},
    mpsc,
};
use std::time::Duration;

// System DNS may be uncancellable. These bounded, credential-free helpers can
// only send addresses; a late result never authenticates or starts remote IO.
static RESOLVERS: AtomicUsize = AtomicUsize::new(0);

struct ResolverLease;
impl Drop for ResolverLease {
    fn drop(&mut self) {
        RESOLVERS.fetch_sub(1, Ordering::SeqCst);
    }
}

fn resolve(host: &str, port: u16, transport: &Transport) -> AppResult<Vec<SocketAddr>> {
    if let Ok(ip) = host.parse::<IpAddr>() {
        return Ok(vec![SocketAddr::new(ip, port)]);
    }
    loop {
        transport.check()?;
        if RESOLVERS
            .try_update(Ordering::SeqCst, Ordering::SeqCst, |count| {
                (count < 4).then_some(count + 1)
            })
            .is_ok()
        {
            break;
        }
        std::thread::sleep(POLL);
    }
    let lease = ResolverLease;
    let name = host.to_owned();
    let (tx, rx) = mpsc::sync_channel(1);
    std::thread::Builder::new()
        .name("ssh-resolver".into())
        .spawn(move || {
            let _lease = lease;
            let _ = tx.send(
                (name.as_str(), port)
                    .to_socket_addrs()
                    .map(|values| values.collect()),
            );
        })?;
    loop {
        transport.check()?;
        match rx.recv_timeout(POLL) {
            Ok(result) => return result.map_err(Into::into),
            Err(mpsc::RecvTimeoutError::Timeout) => {}
            Err(mpsc::RecvTimeoutError::Disconnected) => {
                return Err(AppError::external(
                    "io:operation",
                    "SSH resolver exited without a result",
                ))
            }
        }
    }
}

pub(super) fn connect_tcp(host: &str, port: u16, transport: &Transport) -> AppResult<TcpStream> {
    let host = host.trim();
    crate::core::diagnostics::context::event(
        &json!({"event":"call","method":"ssh.resolve","parameters":{"host":host,"port":port}}),
    );
    let mut addresses = resolve(host, port, transport)?;
    crate::core::diagnostics::context::event(
        &json!({"event":"return","method":"ssh.resolve","addresses":addresses.iter().map(ToString::to_string).collect::<Vec<_>>()}),
    );
    if host.eq_ignore_ascii_case("localhost") {
        addresses.sort_by_key(|addr| !addr.is_ipv4());
    }
    let mut last_error = None;
    for address in addresses {
        transport.check()?;
        let timeout = Duration::from_secs(12).min(transport.remaining());
        let result = call(
            "ssh.tcpConnect",
            json!({"address":address.to_string(),"timeoutMs":timeout.as_millis()}),
            || {
                tauri::async_runtime::block_on(async {
                    let connect = tokio::net::TcpStream::connect(address);
                    tokio::pin!(connect);
                    let deadline = tokio::time::sleep(timeout);
                    tokio::pin!(deadline);
                    loop {
                        if let Err(error) = transport.check() {
                            return Err(std::io::Error::other(error));
                        }
                        tokio::select! {
                            result = &mut connect => return result.and_then(|stream| stream.into_std()),
                            _ = &mut deadline => return Err(std::io::Error::from(std::io::ErrorKind::TimedOut)),
                            _ = tokio::time::sleep(POLL) => {},
                        }
                    }
                })
            },
            unit,
        );
        match result {
            Ok(socket) => {
                socket.set_nonblocking(false)?;
                socket.set_nodelay(true)?;
                transport.attach(&socket)?;
                transport.check()?;
                return Ok(socket);
            }
            Err(error) => last_error = Some(error),
        }
    }
    transport.check()?;
    Err(AppError::from(
        last_error.unwrap_or_else(|| std::io::Error::from(std::io::ErrorKind::AddrNotAvailable)),
    )
    .context("Connecting to SSH host")
    .with_arg("host", host)
    .with_arg("port", port))
}
