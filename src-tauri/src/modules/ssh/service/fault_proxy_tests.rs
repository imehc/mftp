//! Small bounded loopback fault proxy for opt-in SSH acceptance tests.
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::{
    atomic::{AtomicBool, AtomicUsize, Ordering},
    Arc,
};
use std::thread::JoinHandle;
use std::time::Duration;

pub(super) struct Proxy {
    pub(super) port: u16,
    pub(super) freeze: Arc<AtomicUsize>,
    pub(super) connections: Arc<AtomicUsize>,
    pub(super) upload_chunk: Arc<AtomicUsize>,
    pub(super) download_chunk: Arc<AtomicUsize>,
    pub(super) bytes: Arc<AtomicUsize>,
    stop: Arc<AtomicBool>,
    worker: Option<JoinHandle<()>>,
}

impl Proxy {
    pub(super) fn new(upstream_port: u16) -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        listener.set_nonblocking(true).unwrap();
        let mut proxy = Self {
            port: listener.local_addr().unwrap().port(),
            freeze: Arc::new(AtomicUsize::new(0)),
            connections: Arc::new(AtomicUsize::new(0)),
            upload_chunk: Arc::new(AtomicUsize::new(32 * 1024)),
            download_chunk: Arc::new(AtomicUsize::new(32 * 1024)),
            bytes: Arc::new(AtomicUsize::new(0)),
            stop: Arc::new(AtomicBool::new(false)),
            worker: None,
        };
        let (freeze, connections, stop) = (
            proxy.freeze.clone(),
            proxy.connections.clone(),
            proxy.stop.clone(),
        );
        let upload_chunk = proxy.upload_chunk.clone();
        let download_chunk = proxy.download_chunk.clone();
        let bytes = proxy.bytes.clone();
        proxy.worker = Some(std::thread::spawn(move || {
            let mut workers = Vec::new();
            while !stop.load(Ordering::SeqCst) {
                match listener.accept() {
                    Ok((client, _)) => {
                        let id = connections.fetch_add(1, Ordering::SeqCst) + 1;
                        let (freeze, stop) = (freeze.clone(), stop.clone());
                        let upload_chunk = upload_chunk.clone();
                        let download_chunk = download_chunk.clone();
                        let bytes = bytes.clone();
                        workers.push(std::thread::spawn(move || {
                            let _ = relay(
                                client,
                                upstream_port,
                                id,
                                &freeze,
                                &stop,
                                &upload_chunk,
                                &download_chunk,
                                &bytes,
                            );
                        }));
                    }
                    Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                        std::thread::sleep(Duration::from_millis(2))
                    }
                    Err(error) => panic!("accept: {error}"),
                }
            }
            for worker in workers {
                worker.join().unwrap();
            }
        }));
        proxy
    }
}

impl Drop for Proxy {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
        if let Some(worker) = self.worker.take() {
            worker.join().unwrap();
        }
    }
}

#[expect(clippy::too_many_arguments, reason = "isolated fault proxy controls")]
fn relay(
    mut client: TcpStream,
    port: u16,
    id: usize,
    freeze: &AtomicUsize,
    stop: &AtomicBool,
    upload_chunk: &AtomicUsize,
    download_chunk: &AtomicUsize,
    bytes: &AtomicUsize,
) -> std::io::Result<()> {
    let mut server =
        TcpStream::connect_timeout(&([127, 0, 0, 1], port).into(), Duration::from_secs(2))?;
    client.set_nonblocking(true)?;
    server.set_nonblocking(true)?;
    client.set_nodelay(true)?;
    server.set_nodelay(true)?;
    let mut upload = Buffer::default();
    let mut download = Buffer::default();
    while !stop.load(Ordering::SeqCst) {
        if freeze.load(Ordering::SeqCst) != id
            && (!upload.forward(
                &mut client,
                &mut server,
                upload_chunk.load(Ordering::SeqCst),
                bytes,
            )? || !download.forward(
                &mut server,
                &mut client,
                download_chunk.load(Ordering::SeqCst),
                bytes,
            )?)
        {
            break;
        }
        // Deliberately slow enough to exercise pauses during real file writes.
        std::thread::sleep(Duration::from_millis(2));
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
        source: &mut TcpStream,
        target: &mut TcpStream,
        chunk: usize,
        bytes: &AtomicUsize,
    ) -> std::io::Result<bool> {
        if self.bytes.is_empty() {
            let mut buffer = [0; 32 * 1024];
            let limit = chunk.clamp(1, buffer.len());
            match source.read(&mut buffer[..limit]) {
                Ok(0) => return Ok(false),
                Ok(count) => self.bytes.extend_from_slice(&buffer[..count]),
                Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => return Ok(true),
                Err(error) => return Err(error),
            }
        }
        match target.write(&self.bytes[self.sent..]) {
            Ok(0) => return Ok(false),
            Ok(count) => {
                self.sent += count;
                bytes.fetch_add(count, Ordering::SeqCst);
            }
            Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {}
            Err(error) => return Err(error),
        }
        if self.sent == self.bytes.len() {
            self.bytes.clear();
            self.sent = 0;
        }
        Ok(true)
    }
}
