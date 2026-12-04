use super::super::{operation_control::Scope, transport::Watchdog, types::TransferFlag};
use super::*;
use std::time::{Duration, Instant};

#[test]
fn stalled_agent_socket_is_closed_on_cancellation_and_relay_is_joined() {
    let path = std::env::temp_dir().join(format!("ma-{}", uuid::Uuid::new_v4().simple()));
    let upstream = UnixListener::bind(&path).unwrap();
    let flag = Arc::new(TransferFlag::new(false, false));
    let _scope = Scope::enter(flag.clone());
    let watchdog = Watchdog::new().unwrap();
    let bridge = Bridge::start(path.clone(), watchdog.transport.clone()).unwrap();
    let mut client = UnixStream::connect(bridge.path()).unwrap();
    client
        .set_read_timeout(Some(Duration::from_secs(2)))
        .unwrap();
    let (_peer, _) = upstream.accept().unwrap();
    client.write_all(b"waiting for agent response").unwrap();
    let started = Instant::now();
    flag.control.lock().cancelled = true;
    let mut byte = [0];
    assert!(matches!(client.read(&mut byte), Ok(0) | Err(_)));
    let directory = bridge.directory.clone();
    drop(bridge);
    assert!(started.elapsed() < Duration::from_secs(1));
    assert!(!directory.exists());
    std::fs::remove_file(path).unwrap();
}
