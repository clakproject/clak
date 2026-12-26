//! The MCP server over Streamable HTTP: one request, one JSON answer. It keeps no session and
//! opens no stream, because it never has anything to say first.

use crate::Inner;
use crate::grants::Bearer;
use axum::body::Bytes;
use axum::extract::State;
use axum::http::{HeaderMap, StatusCode, header};
use axum::response::{IntoResponse, Response};
use base64::Engine as _;
use clak_agent::mcp::{self, Incoming, Place, Server};
use clak_hub::{AgentIdentity, Progress, requests};
use serde_json::{Map, Value};
use std::sync::Arc;
use std::time::Duration;
use tokio_util::sync::CancellationToken;

/// Agents give up on a call (Claude, after 240 seconds): Clak answers first.
const MOST_WAIT: f64 = 200.0;

const SERVER: Server = Server {
    place: Place::Phone,
};

/// Without a good token: where to get one.
fn unauthorized(inner: &Inner) -> Response {
    let from = format!(
        "Bearer resource_metadata=\"{}/.well-known/oauth-protected-resource/mcp\"",
        inner.base
    );
    (StatusCode::UNAUTHORIZED, [(header::WWW_AUTHENTICATE, from)]).into_response()
}

fn json(value: &Value) -> Response {
    let kind = [(header::CONTENT_TYPE, "application/json")];
    (kind, clak_wire::json::text(value)).into_response()
}

fn add_clak_icon(reply: &mut Value) {
    let server_info = reply["result"]["serverInfo"]
        .as_object_mut()
        .expect("initialize reply has serverInfo");
    let icon = include_bytes!("../../clak-app/icons/icon.svg");
    let source = format!(
        "data:image/svg+xml;base64,{}",
        base64::engine::general_purpose::STANDARD.encode(icon)
    );
    server_info.insert(
        "icons".into(),
        serde_json::json!([{
            "src": source,
            "mimeType": "image/svg+xml",
            "sizes": ["any"]
        }]),
    );
}

/// GET asks for a stream, DELETE ends a session: there is neither.
pub async fn no_stream() -> StatusCode {
    StatusCode::METHOD_NOT_ALLOWED
}

pub async fn message(State(inner): State<Arc<Inner>>, headers: HeaderMap, body: Bytes) -> Response {
    let text = |name: header::HeaderName| headers.get(name).and_then(|v| v.to_str().ok());
    let token = text(header::AUTHORIZATION)
        .and_then(|v| v.split_once(' '))
        .filter(|(scheme, _)| scheme.eq_ignore_ascii_case("bearer"))
        .map(|(_, token)| token.trim());
    let bearer = token.and_then(|token| inner.grants().access(token));
    let Some(bearer) = bearer else {
        return unauthorized(&inner);
    };
    // Agents call from their servers, or from a program. If a web page does, it must be the one
    // that signed in.
    if text(header::ORIGIN).is_some_and(|origin| !bearer.comes_from(origin)) {
        return StatusCode::FORBIDDEN.into_response();
    }
    let Some(message) = clak_wire::json::object(&body) else {
        let refused = mcp::failed(Value::Null, -32700, "Not a JSON-RPC message");
        return (StatusCode::BAD_REQUEST, json(&refused)).into_response();
    };
    match SERVER.read(&message) {
        Incoming::Nothing => StatusCode::ACCEPTED.into_response(),
        Incoming::Reply(mut reply) if reply.get("id").is_some() => {
            if message.get("method").and_then(Value::as_str) == Some("initialize") {
                add_clak_icon(&mut reply);
            }
            json(&reply)
        }
        // A subscription's notices would need a stream.
        Incoming::Reply(_) => {
            let id = message.get("id").cloned().unwrap_or(Value::Null);
            json(&mcp::failed(id, -32601, "Method not found"))
        }
        Incoming::Call {
            id,
            parameters,
            modern,
        } => {
            let agent = agent(&inner, &bearer);
            let result = call(&inner, agent, &parameters).await;
            json(&mcp::called(id, result, modern))
        }
    }
}

/// The user allowed this agent when it signed in: its sessions don't ask that again, only what
/// it may use. One the user disconnected in Status asks, until a new session.
fn agent(inner: &Inner, bearer: &Bearer) -> AgentIdentity {
    let (agent, new) = inner.agents.of(bearer);
    if new {
        inner.broker.run(|c| c.authorize(&agent, None, "mcp"));
        inner.changed();
    }
    agent
}

async fn call(
    inner: &Inner,
    agent: AgentIdentity,
    parameters: &Map<String, Value>,
) -> Map<String, Value> {
    let (request, wait) = match mcp::request(parameters) {
        Ok(asked) => asked,
        Err(refused) => return refused,
    };
    // If the agent goes away, or its time is up, the question to the user goes too, and the app is
    // told to stop. The hub does it when `gone` says so: in a task of its own, or it would be
    // dropped together with this, before it can.
    let gone = CancellationToken::new();
    let _gone = gone.clone().drop_guard();
    let broker = inner.broker.clone();
    let answer = tokio::spawn(async move {
        requests::handle(&broker, Some(agent), &request, &gone, Progress::default()).await
    });
    match tokio::time::timeout(Duration::from_secs_f64(wait.min(MOST_WAIT)), answer).await {
        Ok(Ok(Ok(response))) => mcp::answer(parameters, &response),
        Ok(_) => mcp::result("Clak is stopping.", true),
        Err(_) => mcp::result(
            "No answer in time: Clak has withdrawn the call. If it was asking the user, on their phone, ask them to be ready and try again. If the command had already started, check the result before you repeat it.",
            true,
        ),
    }
}
