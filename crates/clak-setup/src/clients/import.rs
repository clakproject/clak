//! Read the server section of JSON, JSON with comments or TOML profiles.

use super::{safe_file, toml};
use serde_json::{Map, Value};
use std::path::Path;

pub(super) fn read(path: &Path, section: &str) -> Option<Map<String, Value>> {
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
