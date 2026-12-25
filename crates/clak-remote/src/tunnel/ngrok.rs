//! ngrok's tunnel, inside Clak: nothing else to install, and an account's address stays the same.
//! ngrok ends the TLS, so it can read what passes: whoever turns this on must be told.

use super::{Connection, Connections, Next, Opened, Tunnel};
use clak_hub::consent::BoxFuture;
use futures_util::TryStreamExt;
use ngrok::prelude::*;
use ngrok::session::{ConnectError, IoStream, default_connect};
use ngrok::tunnel::HttpTunnel;
use std::pin::Pin;
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::task::{Context, Poll};
use std::time::{Duration, Instant};
use tokio::io::{AsyncRead, AsyncWrite, ReadBuf};
use tokio::task::JoinHandle;
use tokio_util::sync::{CancellationToken, DropGuard, WaitForCancellationFutureOwned};

/// How often it checks that the tunnel is still there. ngrok's 10 seconds would wake a phone
/// all the time.
const HEARTBEAT: Duration = Duration::from_secs(45);

/// How long it has to open: without a network, the library would go on trying.
const OPENING: Duration = Duration::from_secs(30);

/// How long an address or a session can still look in use after its tunnel has gone, for example
/// when Android ended Clak without a goodbye, and how often to try.
const TAKEN: Duration = Duration::from_secs(10);
const AGAIN: Duration = Duration::from_secs(1);

/// How long ngrok has to answer when a tunnel or its session closes.
const GOODBYE: Duration = Duration::from_secs(3);

pub struct Ngrok {
    token: String,
    domain: String,
}

impl Ngrok {
    /// `domain` is the account's, or another of the user's. Without it some accounts get a new
    /// address each time, and every agent would have to be connected again.
    pub fn new(token: Option<&str>, domain: Option<&str>) -> Result<Ngrok, String> {
        let domain = domain.ok_or("ngrok needs the account's domain.")?;
        Ok(Ngrok {
            token: token.ok_or("ngrok needs the account's authtoken.")?.into(),
            domain: domain
                .trim_start_matches("https://")
                .trim_end_matches('/')
                .into(),
        })
    }
}

impl Tunnel for Ngrok {
    fn open(&self) -> BoxFuture<Result<Opened, String>> {
        let opening = connect(self.token.clone(), self.domain.clone());
        Box::pin(async move {
            tokio::time::timeout(OPENING, opening)
                .await
                .map_err(|_| "ngrok didn't answer. Check this device's connection.".to_owned())?
        })
    }
}

async fn connect(token: String, domain: String) -> Result<Opened, String> {
    closed().await;
    // Whatever happens from here on, also if the user turns it off meanwhile, the line is cut.
    let cut = CancellationToken::new();
    let guard = cut.clone().drop_guard();
    let mut builder = ngrok::Session::builder();
    builder
        .authtoken(token)
        .client_info("clak", env!("CARGO_PKG_VERSION"), None::<String>)
        .heartbeat_interval(HEARTBEAT)
        .map_err(|e| whole(&e))?
        .connector(move |host, port, tls, error| {
            line(cut.clone(), default_connect(host, port, tls, error))
        });
    let session = patiently(AGAIN, TAKEN, || builder.connect(), is_taken)
        .await
        .map_err(|e| whole(&e))?;
    let mut open = Open {
        session,
        tunnel: None,
        line: Some(guard),
    };
    let mut endpoint = open.session.http_endpoint();
    endpoint.domain(domain);
    let tunnel = patiently(AGAIN, TAKEN, || endpoint.listen(), is_taken)
        .await
        .map_err(|e| whole(&e))?;
    let address = tunnel.url().to_owned();
    open.tunnel = Some(tunnel);
    Ok(Opened {
        address,
        connections: Box::new(open),
    })
}

/// Whether the address, or the last of the sessions that the account can have, is still in use:
/// for a while they are, after what used them has gone.
fn is_taken(error: &impl ngrok::Error) -> bool {
    matches!(error.error_code(), Some("ERR_NGROK_334" | "ERR_NGROK_108"))
}

/// The connection to ngrok, until `cut`. The library says goodbye when a session closes, and then
/// keeps the connection until ngrok ends it: until then, the session counts among the account's.
/// It would also connect again by itself, if it lost the connection while it closes.
async fn line(
    cut: CancellationToken,
    connecting: impl Future<Output = Result<Box<dyn IoStream>, ConnectError>>,
) -> Result<Box<dyn IoStream>, ConnectError> {
    tokio::select! {
        biased;
        _ = cut.cancelled() => Err(ConnectError::Canceled),
        stream = connecting => Ok(Box::new(Line {
            stream: Some(stream?),
            cut: Box::pin(cut.cancelled_owned()),
        })),
    }
}

struct Line {
    /// None once it is cut: dropping it closes it.
    stream: Option<Box<dyn IoStream>>,
    cut: Pin<Box<WaitForCancellationFutureOwned>>,
}

impl AsyncRead for Line {
    fn poll_read(
        mut self: Pin<&mut Self>,
        context: &mut Context<'_>,
        buffer: &mut ReadBuf<'_>,
    ) -> Poll<std::io::Result<()>> {
        // The library always waits here for what ngrok sends, so this is where it finds out.
        if self.stream.is_some() && self.cut.as_mut().poll(context).is_ready() {
            self.stream = None;
        }
        match &mut self.stream {
            Some(stream) => Pin::new(stream).poll_read(context, buffer),
            None => Poll::Ready(Ok(())),
        }
    }
}

impl Line {
    fn stream(&mut self) -> std::io::Result<Pin<&mut Box<dyn IoStream>>> {
        let stream = self.stream.as_mut().map(Pin::new);
        stream.ok_or_else(|| std::io::ErrorKind::BrokenPipe.into())
    }
}

impl AsyncWrite for Line {
    fn poll_write(
        mut self: Pin<&mut Self>,
        context: &mut Context<'_>,
        bytes: &[u8],
    ) -> Poll<std::io::Result<usize>> {
        self.stream()?.poll_write(context, bytes)
    }

    fn poll_flush(
        mut self: Pin<&mut Self>,
        context: &mut Context<'_>,
    ) -> Poll<std::io::Result<()>> {
        self.stream()?.poll_flush(context)
    }

    fn poll_shutdown(
        mut self: Pin<&mut Self>,
        context: &mut Context<'_>,
    ) -> Poll<std::io::Result<()>> {
        self.stream()?.poll_shutdown(context)
    }
}

/// Tries again every `every`, for `most` at least, as long as `wait` says that the error may pass.
async fn patiently<T, E, F: Future<Output = Result<T, E>>>(
    every: Duration,
    most: Duration,
    attempt: impl Fn() -> F,
    wait: impl Fn(&E) -> bool,
) -> Result<T, E> {
    let started = Instant::now();
    loop {
        match attempt().await {
            Err(e) if wait(&e) && started.elapsed() < most => tokio::time::sleep(every).await,
            answer => return answer,
        }
    }
}

/// The tunnels that are closing: the next one, at the same address, waits for them.
static CLOSING: Mutex<Vec<JoinHandle<()>>> = Mutex::new(vec![]);

fn closing() -> MutexGuard<'static, Vec<JoinHandle<()>>> {
    CLOSING.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Waits for the tunnels turned off before.
async fn closed() {
    let closing = std::mem::take(&mut *closing());
    for tunnel in closing {
        // An error is a runtime that has ended, and the tunnel with it.
        let _ = tunnel.await;
    }
}

/// A session, and its tunnel once it is open. The library keeps a copy of the session for itself,
/// so dropping ours doesn't end it: it has to be closed, also when the tunnel doesn't open.
struct Open {
    session: ngrok::Session,
    tunnel: Option<HttpTunnel>,
    /// Dropping it cuts the connection.
    line: Option<DropGuard>,
}

impl Drop for Open {
    fn drop(&mut self) {
        // Without a runtime everything is ending, the session too.
        let Ok(runtime) = tokio::runtime::Handle::try_current() else {
            return;
        };
        let mut session = self.session.clone();
        let (tunnel, line) = (self.tunnel.take(), self.line.take());
        let task = runtime.spawn(async move {
            // The tunnel first, and until ngrok answers: from then on its address is free. Ending
            // only the session, ngrok finds out later.
            if let Some(mut tunnel) = tunnel {
                let _ = tokio::time::timeout(GOODBYE, tunnel.close()).await;
            }
            let _ = tokio::time::timeout(GOODBYE, session.close()).await;
            drop(line);
        });
        let mut closing = closing();
        closing.retain(|task| !task.is_finished());
        closing.push(task);
    }
}

impl Connections for Open {
    fn next(&mut self) -> Next<'_> {
        Box::pin(async {
            let connection = self.tunnel.as_mut()?.try_next().await.ok().flatten()?;
            Some(Box::new(connection) as Box<dyn Connection>)
        })
    }
}

/// An error with its causes: ngrok's say little without.
fn whole(error: &dyn std::error::Error) -> String {
    let mut text = error.to_string();
    let mut cause = error.source();
    while let Some(error) = cause {
        let more = error.to_string();
        if !text.contains(&more) {
            text = format!("{text}: {more}");
        }
        cause = error.source();
    }
    text
}

#[cfg(test)]
mod tests {
    use super::*;
    use ngrok::session::RpcError;
    use std::cell::Cell;
    use tokio::io::{AsyncReadExt, AsyncWriteExt, DuplexStream};

    #[tokio::test]
    async fn an_address_still_taken_is_tried_again() {
        let every = Duration::from_millis(1);
        let tries = Cell::new(0);
        let attempt = |free_at: u32, error: &'static str| {
            tries.set(tries.get() + 1);
            std::future::ready(if tries.get() >= free_at {
                Ok(())
            } else {
                Err(error)
            })
        };
        let taken = |error: &&str| *error == "taken";

        let most = Duration::from_secs(60);
        let freed = patiently(every, most, || attempt(3, "taken"), taken).await;
        assert_eq!((freed, tries.replace(0)), (Ok(()), 3));

        // Another error, or another device that has the address: the user is told.
        let wrong = patiently(every, most, || attempt(3, "wrong"), taken).await;
        assert_eq!((wrong, tries.replace(0)), (Err("wrong"), 1));
        let most = Duration::from_millis(20);
        let never = patiently(every, most, || attempt(u32::MAX, "taken"), taken).await;
        assert_eq!(never, Err("taken"));
        assert!(tries.get() > 1);
    }

    #[test]
    fn ngrok_says_that_the_address_is_taken() {
        let answer =
            "The endpoint 'https://example.ngrok-free.dev' is already online.\n\nERR_NGROK_334";
        assert!(is_taken(&RpcError::Response(answer.into())));
        assert!(!is_taken(&RpcError::Response("ERR_NGROK_105".into())));
        // The account's sessions are said to be too many while it signs in.
        let many = RpcError::Response("Your account is limited to 3.\n\nERR_NGROK_108".into());
        assert!(is_taken(&ConnectError::Auth(many)));
    }

    async fn over(stream: DuplexStream) -> Result<Box<dyn IoStream>, ConnectError> {
        Ok(Box::new(stream))
    }

    /// What arrives until the connection ends, which has to be soon.
    async fn rest(mut ngrok: DuplexStream) -> Vec<u8> {
        let mut all = Vec::new();
        let read = tokio::time::timeout(Duration::from_secs(5), ngrok.read_to_end(&mut all));
        read.await.expect("the connection ends").unwrap();
        all
    }

    #[tokio::test]
    async fn a_line_ends_when_it_is_cut() {
        let cut = CancellationToken::new();
        let (ours, ngrok) = tokio::io::duplex(64);
        let mut line = line(cut.clone(), over(ours)).await.unwrap();
        line.write_all(b"bye").await.unwrap();
        // Whoever has it is still waiting, as the library does.
        let (mut reading, mut writing) = tokio::io::split(line);
        let reading = tokio::spawn(async move { reading.read(&mut [0; 8]).await });
        tokio::task::yield_now().await;
        cut.cancel();
        assert_eq!(rest(ngrok).await, b"bye");
        assert_eq!(reading.await.unwrap().unwrap(), 0);
        assert!(writing.write_all(b"more").await.is_err());

        // And there is no other.
        let (ours, _ngrok) = tokio::io::duplex(64);
        let again = super::line(cut, over(ours)).await;
        assert!(matches!(again, Err(ConnectError::Canceled)));
    }

    #[tokio::test]
    async fn turned_off_while_it_signs_in_nothing_stays_open() {
        let (ours, ngrok) = tokio::io::duplex(64 * 1024);
        let ours = Mutex::new(Some(ours));
        let cut = CancellationToken::new();
        let guard = cut.clone().drop_guard();
        let mut builder = ngrok::Session::builder();
        builder.connector(move |_, _, _, _| {
            let stream = ours.lock().unwrap().take().expect("it connects once");
            line(cut.clone(), over(stream))
        });
        // ngrok never answers.
        let connecting = tokio::time::timeout(Duration::from_millis(50), builder.connect());
        assert!(connecting.await.is_err());
        drop(guard);
        assert!(!rest(ngrok).await.is_empty(), "it had begun");
    }

    #[tokio::test]
    async fn the_next_tunnel_waits_for_the_last_to_close() {
        let done = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
        let last = done.clone();
        closing().push(tokio::spawn(async move {
            tokio::time::sleep(Duration::from_millis(50)).await;
            last.store(true, std::sync::atomic::Ordering::SeqCst);
        }));
        closed().await;
        assert!(done.load(std::sync::atomic::Ordering::SeqCst));
    }
}
