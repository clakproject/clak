//! The permission bypass: whose requests skip the questions, and until when. The hub holds
//! one at most, and ends it by itself (see [`crate::Core::start_bypass`]).

use clak_wire::json::{float, now};
use serde_json::{Value, json};
use std::time::{Duration, Instant};
use tokio_util::sync::CancellationToken;

pub(crate) enum Scope {
    /// Every agent, and the programs that connect. The token drops the programs that got in
    /// this way.
    Everyone(CancellationToken),
    /// One connected agent, by its key. Programs still need the user, and so do Clak's own
    /// settings: a server added there would outlast the bypass, for every agent.
    Agent(String),
}

pub(crate) struct Bypass {
    scope: Scope,
    /// Without it, the bypass lasts as long as the hub.
    end: Option<End>,
}

/// The same instant on both clocks: the monotonic one can stop while the computer sleeps,
/// and the wall clock can be set back. The first to get there counts.
struct End {
    wall: f64,
    monotonic: Instant,
}

impl End {
    fn reached(&self, wall: f64, monotonic: Instant) -> bool {
        wall >= self.wall || monotonic >= self.monotonic
    }
}

impl Bypass {
    pub fn new(scope: Scope, lasts: Option<Duration>) -> Bypass {
        Bypass {
            scope,
            end: lasts.map(|lasts| End {
                wall: now() + lasts.as_secs_f64(),
                monotonic: Instant::now() + lasts,
            }),
        }
    }

    pub fn covers(&self, session_key: &str) -> bool {
        match &self.scope {
            Scope::Everyone(_) => true,
            Scope::Agent(key) => key == session_key,
        }
    }

    /// Set while programs get in without a question: cancelled when that ends.
    pub fn programs(&self) -> Option<&CancellationToken> {
        match &self.scope {
            Scope::Everyone(end) => Some(end),
            Scope::Agent(_) => None,
        }
    }

    /// The key of the only agent it is for.
    pub fn agent(&self) -> Option<&str> {
        match &self.scope {
            Scope::Everyone(_) => None,
            Scope::Agent(key) => Some(key),
        }
    }

    pub fn is_over(&self) -> bool {
        self.end
            .as_ref()
            .is_some_and(|end| end.reached(now(), Instant::now()))
    }

    /// When it ends, in seconds since 1970; null if it lasts as long as the hub.
    pub fn until(&self) -> Value {
        self.end.as_ref().map_or(json!(null), |end| float(end.wall))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_first_clock_to_get_there_ends_it() {
        let start = Instant::now();
        let hour = Duration::from_secs(3600);
        let end = End {
            wall: 4600.0,
            monotonic: start + hour,
        };
        assert!(!end.reached(4599.0, start + hour / 2));
        // The computer slept: only the wall clock went on.
        assert!(end.reached(4600.0, start));
        // Someone set the wall clock back.
        assert!(end.reached(1000.0, start + hour));
    }
}
