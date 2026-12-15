//! Find local MCP servers without a dependency on a window or a hub instance.
//! [`discover`] reads files only. The caller must request a local HTTP check separately.

mod installed;
#[cfg(test)]
mod tests;

use clak_connectors::launch::Launch;
use clak_setup::{Places, clients};
use serde_json::{Map, Value, json};
use std::collections::BTreeMap;
use std::hash::{BuildHasher, RandomState};
use std::sync::LazyLock;

const FIGMA: (&str, &str) = ("Figma", "http://127.0.0.1:3845/mcp");
const JETBRAINS: (&str, &str) = ("JetBrains", "http://127.0.0.1:64342/stream");

/// Keep credentials in Rust. Use [`Found::to_json`] for the preview.
#[derive(Clone, PartialEq, Eq, Hash)]
#[cfg_attr(test, derive(Debug))]
pub enum Server {
    /// A local program that uses stdio.
    Program {
        program: String,
        args: Vec<String>,
        env: BTreeMap<String, String>,
    },
    /// A server address and an optional bearer token.
    Address { url: String, token: Option<String> },
}

/// The reason for a suggestion. Only a successful MCP exchange confirms a live service.
#[derive(Clone, PartialEq, Eq, Hash)]
#[cfg_attr(test, derive(Debug))]
enum Evidence {
    Profile,
    Bundle,
    Application(&'static str),
    Executable {
        size: u64,
        modified: Option<std::time::SystemTime>,
    },
    Verified(String),
}

/// An import candidate. A problem requires manual setup.
#[derive(Clone, PartialEq, Eq, Hash)]
#[cfg_attr(test, derive(Debug))]
pub struct Found {
    evidence: Evidence,
    pub source: String,
    pub name: String,
    pub server: Server,
    pub problem: Option<String>,
}

impl Found {
    /// A file name alone does not tell Clak which arguments to use. Require the editor.
    pub fn needs_setup(&self) -> bool {
        matches!(self.evidence, Evidence::Executable { .. })
    }

    /// A change to the command or its credentials invalidates the previous selection.
    pub fn key(&self) -> String {
        static KEYS: LazyLock<RandomState> = LazyLock::new(RandomState::new);
        let hash = KEYS.hash_one(self);
        match self.evidence {
            Evidence::Verified(_) => format!("{}/{hash:016x}", self.name),
            _ => format!("{hash:016x}"),
        }
    }

    /// Omit tokens and variable values from the preview.
    pub fn to_json(&self) -> Value {
        let (evidence, hint) = match &self.evidence {
            Evidence::Profile => ("profile", ""),
            Evidence::Bundle => (
                "bundle",
                "An installed desktop extension declares this command.",
            ),
            Evidence::Application(hint) => ("app", *hint),
            Evidence::Executable { .. } => (
                "executable",
                "Only the file name suggests MCP. Check the command and its arguments first.",
            ),
            Evidence::Verified(server) => ("verified", server.as_str()),
        };
        let mut json = json!({
            "evidence": evidence,
            "hint": hint,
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

/// Read client profiles and installed software. Never start a program or connect to a server.
pub fn discover(places: &Places) -> Vec<Found> {
    let mut found = profiles(places);
    installed::collect(places, &mut found);
    for item in &mut found {
        if item.problem.is_none() && !item.needs_setup() {
            item.problem = import_problem(&item.name, &item.server);
        }
    }
    found
}

/// Check the default HTTP addresses on this computer. At import, check only the selected services.
/// A change to the reported MCP name invalidates the selection.
pub async fn check_local_http(selection: Option<&[String]>) -> Vec<Found> {
    let mut found = Vec::new();
    for (name, url) in [FIGMA, JETBRAINS] {
        if let Some(keys) = selection
            && !keys.iter().any(|key| {
                key.split_once('/')
                    .is_some_and(|(service, _)| service == name)
            })
        {
            continue;
        }
        if let Some(reported) = clak_connectors::McpHttp::identify_local(url).await {
            found.push(Found {
                name: name.into(),
                source: "Local HTTP".into(),
                server: Server::Address {
                    url: url.into(),
                    token: None,
                },
                evidence: Evidence::Verified(reported),
                problem: None,
            });
        }
    }
    found
}

fn profiles(places: &Places) -> Vec<Found> {
    let mut found = Vec::new();
    for client in clients::all(places, &[]) {
        let Some(entries) = client.servers() else {
            continue;
        };
        found.extend(entries.into_iter().filter_map(|(name, entry)| {
            server(client.name(), &name, entry.as_object()?, Evidence::Profile)
        }));
    }
    found
}

fn import_problem(name: &str, server: &Server) -> Option<String> {
    match server {
        Server::Address { url, .. } => clak_connectors::problem(Some(name), Some(url)),
        Server::Program { program, args, env } => {
            let launch = Launch {
                program: program.clone(),
                args: args.clone(),
            };
            clak_connectors::connector::problem_stdio(Some(name), env).or_else(|| {
                match Launch::parse(&launch.display()) {
                    Ok(parsed) if parsed == launch => None,
                    Ok(_) => Some("The command cannot be shown with its exact arguments.".into()),
                    Err(problem) => Some(problem),
                }
            })
        }
    }
}

/// Skip Clak itself, disabled entries and unknown transports.
fn server(
    source: &str,
    name: &str,
    entry: &Map<String, Value>,
    evidence: Evidence,
) -> Option<Found> {
    if name.eq_ignore_ascii_case(clients::SERVER)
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
        evidence,
        source: source.to_owned(),
        name: name.to_owned(),
        server,
        problem: problems.into_iter().next(),
    })
}

/// Read variables or headers as text.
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

/// Client apps supply values such as `${input:token}`, `${env:HOME}` or `${workspaceFolder}`.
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
