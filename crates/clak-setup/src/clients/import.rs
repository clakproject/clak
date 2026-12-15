//! Read MCP servers from the client catalog. Only the user can choose which ones to start.
//! The panel gets variable names and a key for each entry. Credentials stay in Rust.

use super::{SERVER, catalog, safe_file, toml};
use crate::Places;
use serde_json::{Map, Value, json};
use std::collections::BTreeMap;
use std::hash::{BuildHasher, RandomState};
use std::path::Path;
use std::sync::LazyLock;

/// What a server is.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub enum Server {
    /// A program on this computer, talked to over stdio.
    Program {
        program: String,
        args: Vec<String>,
        env: BTreeMap<String, String>,
    },
    /// An address, with the token sent as `Authorization: Bearer`.
    Address { url: String, token: Option<String> },
}

/// A server found in another app's configuration.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct Found {
    /// The app: "Cursor".
    pub source: String,
    /// The name it has there.
    pub name: String,
    pub server: Server,
    /// Why Clak can't take it as it is.
    pub problem: Option<String>,
}

impl Found {
    /// A change to the command or its credentials invalidates the previous selection.
    pub fn key(&self) -> String {
        static KEYS: LazyLock<RandomState> = LazyLock::new(RandomState::new);
        format!("{:016x}", KEYS.hash_one(self))
    }

    /// For the panel: never the values of the variables, nor the token.
    pub fn to_json(&self) -> Value {
        let mut json = json!({
            "key": self.key(),
            "source": self.source,
            "name": self.name,
            "problem": self.problem,
        });
        match &self.server {
            Server::Program { program, args, env } => {
                json["transport"] = json!("stdio");
                json["program"] = if secret_arg(program) {
                    json!("Private command")
                } else {
                    json!(program)
                };
                json["args"] = if args.iter().any(|a| secret_arg(a)) {
                    json!(["…"])
                } else {
                    json!(args)
                };
                json["env"] = json!(env.keys().collect::<Vec<_>>());
            }
            Server::Address { url, token } => {
                json["transport"] = json!("http");
                json["url"] = if private_url(url) {
                    json!("Private address")
                } else {
                    json!(url)
                };
                json["token"] = json!(token.is_some());
            }
        }
        json
    }
}

/// Use the same user profiles as the Integration page.
pub fn found(places: &Places) -> Vec<Found> {
    catalog::all(places, &[])
        .into_iter()
        .flat_map(|client| client.servers())
        .collect()
}

pub(super) fn from_file(source: &str, path: &Path, section: &str) -> Vec<Found> {
    let Some(servers) = read(path, section) else {
        return Vec::new();
    };
    servers
        .into_iter()
        .filter_map(|(name, entry)| server(source, &name, entry.as_object()?))
        .collect()
}

fn read(path: &Path, section: &str) -> Option<Map<String, Value>> {
    let file = path.metadata().ok()?;
    if !file.is_file() || file.len() > 8 * 1024 * 1024 {
        return None;
    }
    let (text, _) = safe_file::read(path).ok()?;
    if section == "mcp_servers" {
        let mut config = toml::parse(&text).ok()?;
        let toml::TomlValue::Table(servers) = config.remove(section)? else {
            return None;
        };
        return Some(
            servers
                .into_iter()
                .map(|(key, value)| (key, toml_json(value)))
                .collect(),
        );
    }
    let mut config: Map<String, Value> = serde_json::from_str(&text)
        .or_else(|_| serde_json::from_str(&without_comments(&text)))
        .ok()?;
    match config.remove(section)? {
        Value::Object(servers) => Some(servers),
        _ => None,
    }
}

fn toml_json(value: toml::TomlValue) -> Value {
    use toml::TomlValue::*;
    match value {
        String(s) => Value::String(s),
        Scalar(s) => serde_json::from_str(&s).unwrap_or(Value::Null),
        Array(values) => Value::Array(values.into_iter().map(toml_json).collect()),
        Table(fields) => {
            Value::Object(fields.into_iter().map(|(k, v)| (k, toml_json(v))).collect())
        }
    }
}

/// One server, or `None` if it is Clak itself or nothing Clak can tell.
fn server(source: &str, name: &str, entry: &Map<String, Value>) -> Option<Found> {
    if name.eq_ignore_ascii_case(SERVER)
        || entry.get("enabled") == Some(&Value::Bool(false))
        || entry.get("disabled") == Some(&Value::Bool(true))
    {
        return None;
    }
    let text = |key: &str| entry.get(key).and_then(Value::as_str).map(str::trim);
    let kind = text("type").unwrap_or("");
    let url = text("httpUrl")
        .or_else(|| text("url"))
        .or_else(|| text("serverUrl"))
        .filter(|u| !u.is_empty());
    let command = text("command").filter(|c| !c.is_empty());
    let mut problems = Vec::new();
    if let Some(key) = [
        "cwd",
        "envFile",
        "env_vars",
        "env_http_headers",
        "bearer_token_env_var",
        "http_headers_helper",
        "enabled_tools",
        "disabled_tools",
        "includeTools",
        "excludeTools",
        "disabledTools",
        "oauth",
        "oauth_resource",
        "headersHelper",
    ]
    .iter()
    .find(|key| entry.contains_key(**key))
    {
        problems.push(format!(
            "Clak cannot copy the {key} setting from this file."
        ));
    }
    let server = match (command, url) {
        (Some(program), None) if kind.is_empty() || kind == "stdio" => {
            if is_clak(program) {
                return None;
            }
            let args = match entry.get("args") {
                None | Some(Value::Null) => Vec::new(),
                Some(Value::Array(items)) => items
                    .iter()
                    .map(|a| match a {
                        Value::String(s) => s.clone(),
                        Value::Bool(_) | Value::Number(_) => a.to_string(),
                        _ => {
                            problems.push("Check the command arguments.".to_owned());
                            String::new()
                        }
                    })
                    .collect(),
                Some(_) => {
                    problems.push("Its arguments aren't a list.".to_owned());
                    Vec::new()
                }
            };
            let env = strings(entry.get("env"), "environment variable", &mut problems);
            if secret_arg(program) || args.iter().any(|a| secret_arg(a)) {
                problems.push(
                    "The command may contain credentials. Use environment variables for secrets."
                        .to_owned(),
                );
            }
            Server::Program {
                program: program.to_owned(),
                args,
                env,
            }
        }
        (None, Some(url)) if matches!(kind, "" | "http" | "sse" | "streamable-http") => {
            if private_url(url) {
                problems.push("The address may contain credentials.".to_owned());
            }
            let headers = strings(
                entry.get("headers").or_else(|| entry.get("http_headers")),
                "header",
                &mut problems,
            );
            let mut token = None;
            for (header, value) in &headers {
                let bearer = value
                    .strip_prefix("Bearer ")
                    .or_else(|| value.strip_prefix("bearer "));
                match bearer {
                    Some(t) if header.eq_ignore_ascii_case("authorization") => {
                        token = Some(t.trim().to_owned());
                    }
                    _ => problems.push(format!(
                        "It sends the header {header}, which Clak doesn't send."
                    )),
                }
            }
            Server::Address {
                url: url.to_owned(),
                token,
            }
        }
        _ => return None,
    };
    if mentions_variable(&server) {
        problems.push(format!(
            "It uses values {source} fills in when it starts (${{…}})."
        ));
    }
    Some(Found {
        source: source.to_owned(),
        name: name.to_owned(),
        server,
        problem: problems.into_iter().next(),
    })
}

/// An object of texts: the variables, the headers.
fn strings(
    value: Option<&Value>,
    what: &str,
    problems: &mut Vec<String>,
) -> BTreeMap<String, String> {
    let mut all = BTreeMap::new();
    let Some(value) = value else { return all };
    let Some(object) = value.as_object() else {
        problems.push(format!("Invalid {what} list."));
        return all;
    };
    for (key, value) in object {
        match value {
            Value::String(s) => {
                all.insert(key.clone(), s.clone());
            }
            Value::Number(_) | Value::Bool(_) => {
                all.insert(key.clone(), value.to_string());
            }
            _ => problems.push(format!("The {what} {key} isn't a text.")),
        }
    }
    all
}

/// `${input:token}`, `${env:HOME}`, `${workspaceFolder}`: filled in by the app, not by Clak.
fn mentions_variable(server: &Server) -> bool {
    let has = |s: &str| s.contains("${");
    match server {
        Server::Program { program, args, env } => {
            has(program) || args.iter().any(|a| has(a)) || env.values().any(|v| has(v))
        }
        Server::Address { url, token } => has(url) || token.as_deref().is_some_and(has),
    }
}

/// The shim that brings Clak into the app.
fn is_clak(program: &str) -> bool {
    let file = program.rsplit(['/', '\\']).next().unwrap_or(program);
    file.eq_ignore_ascii_case("clak-shim") || file.eq_ignore_ascii_case("clak-shim.exe")
}

fn private_url(url: &str) -> bool {
    url.contains(['?', '#'])
        || url.split_once("://").is_some_and(|(_, rest)| {
            rest.split('/')
                .next()
                .is_some_and(|host| host.contains('@'))
        })
}

/// A flag, header or assignment can carry a credential even in a shell command.
fn secret_arg(arg: &str) -> bool {
    if arg.contains("://") && private_url(arg) {
        return true;
    }
    arg.split_whitespace().any(|word| {
        let lower = word.trim_matches(['"', '\'']).to_ascii_lowercase();
        let flag = lower.split(['=', ':']).next().unwrap_or_default();
        if flag == "bearer" || flag == "authorization" {
            return true;
        }
        (flag.starts_with('-') || flag.len() < lower.len())
            && [
                "key",
                "token",
                "secret",
                "password",
                "passwd",
                "authorization",
                "bearer",
            ]
            .iter()
            .any(|word| flag.ends_with(word))
    })
}

/// The text without `//` and `/* */` comments and without the commas before `}` or `]`,
/// strings left as they are.
fn without_comments(text: &str) -> String {
    let chars: Vec<char> = text.chars().collect();
    let mut out = String::with_capacity(text.len());
    let mut i = 0;
    let mut in_string = false;
    while i < chars.len() {
        let c = chars[i];
        if in_string {
            out.push(c);
            if c == '\\' {
                if let Some(&next) = chars.get(i + 1) {
                    out.push(next);
                    i += 1;
                }
            } else if c == '"' {
                in_string = false;
            }
        } else if c == '"' {
            in_string = true;
            out.push(c);
        } else if c == '/' && chars.get(i + 1) == Some(&'/') {
            while i < chars.len() && chars[i] != '\n' {
                i += 1;
            }
            continue;
        } else if c == '/' && chars.get(i + 1) == Some(&'*') {
            i += 2;
            while i < chars.len() && !(chars[i] == '*' && chars.get(i + 1) == Some(&'/')) {
                i += 1;
            }
            i += 2;
            continue;
        } else if c == ',' {
            let next = chars[i + 1..].iter().find(|c| !c.is_whitespace());
            if !matches!(next, Some('}') | Some(']')) {
                out.push(c);
            }
        } else {
            out.push(c);
        }
        i += 1;
    }
    out
}
