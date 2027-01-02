use super::{McpServiceState, McpServiceStatus};
use crate::modules::mcp::transport_tests::Fixture;

#[tokio::test]
async fn stop_wins_while_start_is_binding() {
    let fixture = Fixture::new();
    let server = fixture.server();
    let starting = server.clone();
    let (entered, wait_for_bind) = tokio::sync::oneshot::channel();
    let (resume, wait_for_resume) = std::sync::mpsc::channel();
    let start = tokio::spawn(async move {
        starting
            .start_with(move |_| {
                entered.send(()).unwrap();
                wait_for_resume.recv().unwrap();
                let listener = std::net::TcpListener::bind((std::net::Ipv4Addr::LOCALHOST, 0))?;
                listener.set_nonblocking(true)?;
                let port = listener.local_addr()?.port();
                Ok((listener, port))
            })
            .await
    });
    wait_for_bind.await.unwrap();
    let starting_state = server.status().state;
    let busy_error = server.start().await.unwrap_err();
    let done = server.request_stop().unwrap();
    let stopping_state = server.status().state;
    let waiting = !*done.done.lock();
    resume.send(()).unwrap();
    start.await.unwrap().unwrap();
    assert_eq!(starting_state, McpServiceState::Starting);
    assert_eq!(busy_error.code, "mcp:busy");
    assert_eq!(stopping_state, McpServiceState::Stopping);
    assert!(waiting);
    assert!(*done.done.lock());
    assert_eq!(server.status(), McpServiceStatus::stopped());
    assert!(!server.is_busy());
}
