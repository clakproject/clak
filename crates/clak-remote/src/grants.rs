//! Who signed in. A grant is one connector of one client: its tokens last until the
//! user revokes them, or nobody uses them for a year. The refresh token changes at every use. The
//! file keeps only their hashes: who reads it can't come in.

use crate::{now, secret};
use clak_hub::AgentIdentity;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant};

/// How long a grant lasts from its last use, with both its tokens. A short access token would have
/// to be refreshed while the phone can be reached: an agent that tries when it can't gives up, and
/// the user has to connect it again. It would protect little here, where the hub looks up the
/// token at every call and [`Grants::revoke`] ends it at once.
pub const LASTS: f64 = 365.0 * DAY;
const DAY: f64 = 24.0 * 3600.0;

/// While a grant is used, how old its last use can be in the file: the page reads it from there
/// when remote access is off, also if Android ended Clak before [`Grants::save`] at the end.
const SAVED_EVERY: f64 = 60.0;

/// How long the refresh token just replaced still works: the answer with the new one can get
/// lost on the way. After that, someone who uses it has a copy.
const LOST_ANSWER: f64 = 60.0;

/// How long a replaced refresh token is remembered, to know a copy when it is used.
const REMEMBERED: f64 = 30.0 * DAY;

/// The replaced refresh tokens a grant remembers. An agent that refreshes every hour has 720 in
/// [`REMEMBERED`]: only a loop gets here, and it has to sign in again.
const MOST_REPLACED: usize = 2000;

/// A remote agent's session in the hub: without a call for this long, its permissions end.
pub const SESSION: Duration = Duration::from_secs(3600);

pub fn hash(token: &str) -> String {
    hex::encode(Sha256::digest(token.as_bytes()))
}

struct Grant {
    id: String,
    name: String,
    /// Where it signed in from, in words.
    from: String,
    /// The site it signed in from, as an `Origin` says it. None for a program or an app.
    site: Option<String>,
    since: f64,
    last: f64,
    access: (String, f64),
    refresh: (String, f64),
    /// Those before, and until when each still works. After that they are kept for
    /// [`REMEMBERED`].
    replaced: Vec<(String, f64)>,
}

/// Who a good token belongs to.
#[derive(Clone)]
pub struct Bearer {
    pub grant: String,
    pub name: String,
    pub from: String,
    site: Option<String>,
}

impl Bearer {
    /// Whether a request with this `Origin` can be the agent's. For one that signed in from a
    /// site, it is that site. A program or an app has none that is known: whatever it says is
    /// good, but another site isn't.
    pub fn comes_from(&self, origin: &str) -> bool {
        let Ok(url) = url::Url::parse(origin) else {
            return self.site.is_none();
        };
        match &self.site {
            Some(site) => url.origin().ascii_serialization() == *site,
            None => !matches!(url.scheme(), "http" | "https") || is_loopback(&url),
        }
    }
}

/// Whether an address is on the device of whoever opens it.
pub(crate) fn is_loopback(uri: &url::Url) -> bool {
    matches!(uri.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"))
}

/// What the client gets, once.
pub struct Tokens {
    pub access: String,
    pub refresh: String,
}

pub struct Grants {
    path: PathBuf,
    list: Vec<Grant>,
}

impl Grants {
    pub fn load(home: &Path) -> Grants {
        let path = home.join("remote.json");
        let list = std::fs::read(&path)
            .ok()
            .and_then(|bytes| serde_json::from_slice::<Value>(&bytes).ok())
            .and_then(|file| file["grants"].as_array().cloned())
            .into_iter()
            .flatten()
            .filter_map(|item| read(&item))
            .collect();
        Grants { path, list }
    }

    pub(crate) fn save(&self) {
        let grants: Vec<Value> = self.list.iter().map(write).collect();
        let draft = self.path.with_extension("json.tmp");
        // If it can't be written, the grants last as long as the hub.
        let _ = write_private(&draft, json!({ "grants": grants }).to_string().as_bytes())
            .and_then(|()| std::fs::rename(&draft, &self.path));
    }

    pub fn add(&mut self, name: &str, from: &str, site: Option<String>) -> Tokens {
        let tokens = Tokens {
            access: secret(),
            refresh: secret(),
        };
        self.list.push(Grant {
            id: clak_wire::json::new_id("remote"),
            name: name.to_owned(),
            from: from.to_owned(),
            site,
            since: now(),
            last: now(),
            access: (hash(&tokens.access), now() + LASTS),
            refresh: (hash(&tokens.refresh), now() + LASTS),
            replaced: vec![],
        });
        self.save();
        tokens
    }

    /// Whose access token this is, if it is still good. Using it makes the grant last longer.
    pub fn access(&mut self, token: &str) -> Option<Bearer> {
        let hash = hash(token);
        let grant = self
            .list
            .iter_mut()
            .find(|g| g.access.0 == hash && g.access.1 > now())?;
        grant.last = now();
        let bearer = Bearer {
            grant: grant.id.clone(),
            name: grant.name.clone(),
            from: grant.from.clone(),
            site: grant.site.clone(),
        };
        // The file isn't written at every call.
        let until = grant.last + LASTS;
        if until - grant.access.1 > SAVED_EVERY {
            grant.access.1 = until;
            grant.refresh.1 = until;
            self.save();
        }
        Some(bearer)
    }

    /// New tokens for a refresh token. One already replaced, and not a moment ago, means that
    /// two have it: nobody can say which is the thief, so the grant ends. `Err` has its id.
    ///
    /// When the one before is used again, its first answer may have been lost, or not: the tokens
    /// of that answer are replaced like any other, so whoever has them isn't locked out at once,
    /// and is noticed later.
    pub fn refresh(&mut self, token: &str) -> Result<Tokens, Option<String>> {
        let hash = hash(token);
        let at = self
            .list
            .iter()
            .position(|g| g.refresh.0 == hash || g.replaced.iter().any(|r| r.0 == hash));
        let grant = &mut self.list[at.ok_or(None)?];
        let current = grant.refresh.0 == hash;
        let good = if current {
            grant.refresh.1 > now()
        } else {
            grant.replaced.iter().any(|r| r.0 == hash && r.1 > now())
        };
        grant.replaced.retain(|r| r.1 + REMEMBERED > now());
        if !good || grant.replaced.len() >= MOST_REPLACED {
            let id = grant.id.clone();
            self.revoke(&id);
            return Err(Some(id));
        }
        let tokens = Tokens {
            access: secret(),
            refresh: secret(),
        };
        let last = std::mem::take(&mut grant.refresh.0);
        grant.replaced.push((last, now() + LOST_ANSWER));
        grant.last = now();
        grant.access = (self::hash(&tokens.access), now() + LASTS);
        grant.refresh = (self::hash(&tokens.refresh), now() + LASTS);
        self.save();
        Ok(tokens)
    }

    pub fn revoke(&mut self, id: &str) {
        self.list.retain(|g| g.id != id);
        self.save();
    }

    pub fn list(&self) -> Value {
        self.list
            .iter()
            .filter(|g| g.refresh.1 > now())
            .map(|g| json!({ "id": g.id, "name": g.name, "from": g.from, "since": g.since, "last": g.last }))
            .collect()
    }
}

fn write(grant: &Grant) -> Value {
    json!({
        "id": grant.id,
        "name": grant.name,
        "from": grant.from,
        "site": grant.site,
        "since": grant.since,
        "last": grant.last,
        "access": grant.access,
        "refresh": grant.refresh,
        "replaced": grant.replaced,
    })
}

fn read(item: &Value) -> Option<Grant> {
    let token = |value: &Value| Some((value[0].as_str()?.to_owned(), value[1].as_f64()?));
    Some(Grant {
        id: item["id"].as_str()?.to_owned(),
        name: item["name"].as_str()?.to_owned(),
        from: item["from"].as_str()?.to_owned(),
        site: item["site"].as_str().map(str::to_owned),
        since: item["since"].as_f64()?,
        last: item["last"].as_f64()?,
        access: token(&item["access"])?,
        refresh: token(&item["refresh"])?,
        replaced: item["replaced"]
            .as_array()
            .map(|list| list.iter().filter_map(token).collect())
            .unwrap_or_default(),
    })
}

fn write_private(path: &Path, content: &[u8]) -> std::io::Result<()> {
    let mut options = std::fs::OpenOptions::new();
    options.create(true).write(true).truncate(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    std::io::Write::write_all(&mut options.open(path)?, content)
}

/// The remote agents at work, for the hub: a grant is an agent, and its session ends after
/// [`SESSION`] without a call. The next call is another session, which has to ask again.
#[derive(Clone, Default)]
pub struct Agents(Arc<Mutex<HashMap<String, Session>>>);

struct Session {
    agent: AgentIdentity,
    last: Instant,
}

impl Agents {
    fn sessions(&self) -> MutexGuard<'_, HashMap<String, Session>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// The agent of a grant, and whether its session begins now.
    pub fn of(&self, bearer: &Bearer) -> (AgentIdentity, bool) {
        let mut sessions = self.sessions();
        if let Some(session) = sessions.get_mut(&bearer.grant)
            && session.last.elapsed() < SESSION
        {
            session.last = Instant::now();
            return (session.agent.clone(), false);
        }
        let agent = AgentIdentity::remote(&bearer.name, &bearer.from, (now() * 1e6) as i64);
        let session = Session {
            agent: agent.clone(),
            last: Instant::now(),
        };
        sessions.insert(bearer.grant.clone(), session);
        (agent, true)
    }

    /// For [`clak_hub::Platform::is_alive`].
    pub fn alive(&self, agent: &AgentIdentity) -> bool {
        self.sessions()
            .values()
            .any(|s| s.agent == *agent && s.last.elapsed() < SESSION)
    }

    /// The agent's key in the hub, if it had a session.
    pub fn forget(&self, grant: &str) -> Option<String> {
        self.sessions().remove(grant).map(|s| s.agent.key())
    }

    pub fn clear(&self) {
        self.sessions().clear();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn grants(name: &str) -> Grants {
        let home = std::env::temp_dir().join(format!("clak-grants-{name}-{}", secret()));
        std::fs::create_dir_all(&home).unwrap();
        Grants::load(&home)
    }

    fn end(grants: Grants) {
        let _ = std::fs::remove_dir_all(grants.path.parent().unwrap());
    }

    /// The minute in which a replaced token still works is over.
    fn later(grants: &mut Grants) {
        for replaced in &mut grants.list[0].replaced {
            replaced.1 -= LOST_ANSWER;
        }
        grants.save();
    }

    #[test]
    fn both_answers_to_the_same_token_work_for_a_moment() {
        let mut grants = grants("both");
        let first = grants.add("Agent", "example.com", None).refresh;
        let one = grants.refresh(&first).ok().unwrap().refresh;
        let two = grants.refresh(&first).ok().unwrap().refresh;
        assert!(grants.refresh(&one).is_ok());
        assert!(grants.refresh(&two).is_ok());
        end(grants);
    }

    #[test]
    fn a_copy_is_noticed_whoever_uses_it() {
        let mut grants = grants("copy");
        let first = grants.add("Agent", "example.com", None).refresh;
        let owner = grants.refresh(&first).ok().unwrap().refresh;
        let thief = grants.refresh(&first).ok().unwrap();
        later(&mut grants);
        // Also after a restart.
        let mut grants = Grants::load(grants.path.parent().unwrap());
        assert!(grants.access(&thief.access).is_some());
        let ended = grants.refresh(&owner).err().unwrap();
        assert!(ended.is_some(), "the grant ends, for both");
        assert!(grants.access(&thief.access).is_none());
        assert!(grants.refresh(&thief.refresh).err().unwrap().is_none());
        end(grants);
    }

    #[test]
    fn a_grant_lasts_as_long_as_it_is_used() {
        let mut grants = grants("lasts");
        let tokens = grants.add("Agent", "example.com", None);
        // Used now and then, also over a year, with the hub started again in between.
        for _ in 0..3 {
            let grant = &mut grants.list[0];
            grant.access.1 -= LASTS - DAY;
            grant.refresh.1 -= LASTS - DAY;
            assert!(grants.access(&tokens.access).is_some());
            grants = Grants::load(grants.path.parent().unwrap());
            assert!(grants.list[0].refresh.1 > now() + LASTS - DAY);
        }
        // A year without a call.
        let grant = &mut grants.list[0];
        grant.access.1 -= LASTS;
        grant.refresh.1 -= LASTS;
        assert!(grants.access(&tokens.access).is_none());
        assert!(grants.refresh(&tokens.refresh).is_err());
        end(grants);
    }

    #[test]
    fn the_last_use_reaches_the_file() {
        let mut grants = grants("last");
        let tokens = grants.add("Agent", "example.com", None);
        // Signed in 20 hours ago, and used now.
        let ago = 20.0 * 3600.0;
        let grant = &mut grants.list[0];
        grant.last -= ago;
        grant.access.1 -= ago;
        grant.refresh.1 -= ago;
        grants.save();
        assert!(grants.access(&tokens.access).is_some());
        let file = Grants::load(grants.path.parent().unwrap()).list();
        assert!(file[0]["last"].as_f64().unwrap() > now() - SAVED_EVERY);
        end(grants);
    }

    #[test]
    fn an_agent_that_refreshes_every_hour_keeps_its_access() {
        let mut grants = grants("hourly");
        let mut token = grants.add("Agent", "example.com", None).refresh;
        // The tokens of the last 83 days and more, as many as the most a grant remembers.
        grants.list[0].replaced = (1..=MOST_REPLACED)
            .map(|hours| (hash(&secret()), now() - hours as f64 * 3600.0))
            .collect();
        for _ in 0..3 {
            token = grants.refresh(&token).ok().unwrap().refresh;
        }
        // A copy from this month is still noticed.
        let copy = secret();
        grants.list[0]
            .replaced
            .push((hash(&copy), now() - 29.0 * DAY));
        assert!(grants.refresh(&copy).err().unwrap().is_some());
        assert!(grants.refresh(&token).is_err());
        end(grants);
    }

    #[test]
    fn a_page_calls_only_for_the_site_that_signed_in() {
        let bearer = |site: Option<&str>| Bearer {
            grant: String::new(),
            name: String::new(),
            from: String::new(),
            site: site.map(str::to_owned),
        };
        let site = bearer(Some("https://claude.ai"));
        assert!(site.comes_from("https://claude.ai"));
        for other in [
            "https://evil.example",
            "https://claude.ai:8443",
            "http://localhost",
            "null",
        ] {
            assert!(!site.comes_from(other), "{other}");
        }
        let program = bearer(None);
        for its in [
            "http://localhost:6274",
            "http://127.0.0.1",
            "vscode-file://vscode-app",
            "null",
        ] {
            assert!(program.comes_from(its), "{its}");
        }
        assert!(!program.comes_from("https://evil.example"));
    }
}
