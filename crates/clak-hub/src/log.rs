//! A line of the hub's log: its text, how serious it is, and who and what it is about, so
//! that the panel can take the user there. Never what a command received or returned.

use crate::consent::AgentIdentity;
use crate::core::{AppConn, outcome};
use clak_wire::json::float;
use serde_json::{Value, json};
use std::collections::VecDeque;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LogKind {
    Info,
    /// Something ended, or the user may want to look.
    Warn,
    /// A no, or something that failed.
    Err,
}

impl LogKind {
    pub fn as_str(self) -> &'static str {
        match self {
            LogKind::Info => "info",
            LogKind::Warn => "warn",
            LogKind::Err => "err",
        }
    }
}

/// Who and what a line, or a question to the user, is about: what is known of it.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct About {
    pub(crate) agent: Option<AgentRef>,
    program: Option<String>,
    resource_id: Option<String>,
    call: Option<CallRef>,
}

/// The agent's key gives its session, if it has one when the line is logged.
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct AgentRef {
    pub key: String,
    name: String,
}

#[derive(Debug, Clone, PartialEq)]
struct CallRef {
    grant_id: String,
    call_id: String,
}

impl About {
    pub fn agent(mut self, agent: &AgentIdentity) -> About {
        self.agent = Some(AgentRef {
            key: agent.key(),
            name: agent.name.clone(),
        });
        self
    }

    /// A connected program.
    pub fn app(mut self, app: &AppConn) -> About {
        self.resource_id = Some(app.conn_id.clone());
        self.program(&app.resource.app)
    }

    /// A program that isn't connected yet: only its name.
    pub fn program(mut self, name: &str) -> About {
        self.program = Some(name.to_owned());
        self
    }

    pub(crate) fn call(mut self, grant_id: &str, call_id: &str) -> About {
        self.call = Some(CallRef {
            grant_id: grant_id.to_owned(),
            call_id: call_id.to_owned(),
        });
        self
    }
}

#[derive(Debug, Clone)]
pub struct LogLine {
    kind: LogKind,
    pub(crate) text: String,
    pub(crate) about: About,
}

impl LogLine {
    pub fn new(kind: LogKind, text: impl Into<String>) -> LogLine {
        LogLine {
            kind,
            text: text.into(),
            about: About::default(),
        }
    }

    pub fn info(text: impl Into<String>) -> LogLine {
        LogLine::new(LogKind::Info, text)
    }

    pub fn warn(text: impl Into<String>) -> LogLine {
        LogLine::new(LogKind::Warn, text)
    }

    pub fn err(text: impl Into<String>) -> LogLine {
        LogLine::new(LogKind::Err, text)
    }

    pub fn about(mut self, about: About) -> LogLine {
        self.about = about;
        self
    }

    pub fn agent(mut self, agent: &AgentIdentity) -> LogLine {
        self.about = self.about.agent(agent);
        self
    }

    /// The program it is about, if it is connected.
    pub fn app<'a>(mut self, app: impl Into<Option<&'a AppConn>>) -> LogLine {
        if let Some(app) = app.into() {
            self.about = self.about.app(app);
        }
        self
    }

    /// An agent's finished call: the command and how it went, nothing it sent or received.
    pub(crate) fn finished(about: About, tool: &str, outcome: &str) -> LogLine {
        let who = about.agent.as_ref().map_or("An agent", |a| a.name.as_str());
        let program = about.program.as_deref().unwrap_or("a program");
        let (kind, how) = match outcome {
            outcome::OK => (LogKind::Info, ""),
            outcome::TIMEOUT => (LogKind::Err, ": timed out"),
            outcome::CLOSED => (LogKind::Err, ": the program was closed"),
            outcome::INTERRUPTED => (LogKind::Warn, ": the agent stopped waiting"),
            _ => (LogKind::Err, ": failed"),
        };
        LogLine::new(kind, format!("{who} ran “{tool}” in {program}{how}")).about(about)
    }

    /// The line for the panel. What isn't known is left out.
    pub(crate) fn to_json(&self, ts: f64, session_id: Option<&str>) -> Value {
        let mut item = json!({ "ts": float(ts), "text": self.text, "kind": self.kind.as_str() });
        let about = &self.about;
        for (field, value) in [
            ("session_id", session_id),
            ("agent", about.agent.as_ref().map(|a| a.name.as_str())),
            ("resource_id", about.resource_id.as_deref()),
            ("program", about.program.as_deref()),
            ("grant_id", about.call.as_ref().map(|c| c.grant_id.as_str())),
            ("call_id", about.call.as_ref().map(|c| c.call_id.as_str())),
        ] {
            if let Some(value) = value {
                item[field] = json!(value);
            }
        }
        item
    }
}

/// Adds a line to a log of at most `max`. A full one loses its oldest line, but the oldest
/// call while calls are more than half: an agent that calls in a loop can't push out what
/// was allowed or denied. The panel's pages do the same (`logToDrop` in ui/src/lib/describe.ts).
pub fn keep(log: &mut VecDeque<Value>, item: Value, max: usize) {
    log.push_back(item);
    while log.len() > max {
        let is_call = |item: &Value| item.get("call_id").is_some();
        let calls = log.iter().filter(|i| is_call(i)).count();
        let oldest = if calls * 2 > log.len() {
            log.iter().position(is_call).unwrap_or(0)
        } else {
            0
        };
        log.remove(oldest);
    }
}

impl From<String> for LogLine {
    fn from(text: String) -> LogLine {
        LogLine::info(text)
    }
}

impl From<&str> for LogLine {
    fn from(text: &str) -> LogLine {
        LogLine::info(text)
    }
}
