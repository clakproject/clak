//! What an MCP server asks the user halfway through a command (elicitation, MCP
//! 2025-11-25): a form to fill in, or a page to open in the browser.
//!
//! The hub reads the server's request into a [`Form`] the interfaces draw, or a [`Page`]
//! they show, and checks the answer before it goes back. The rules are only here: an
//! interface sends what the user typed, and shows what [`Form::check`] says at each field.
//!
//! A form is flat: text (with a length, a pattern, or a format: email, uri, date,
//! date-time), a number or an integer (with its range), yes or no, one choice among a list,
//! several choices among a list. Anything else is not a form Clak shows, and the server is
//! told so. A page is a web address (`https` or `http`): the interfaces show it whole, with
//! the site set apart, and open it only when the user says so.

use crate::texts::{clean, secret};
use regex::Regex;
use serde_json::{Map, Number, Value, json};
use std::net::IpAddr;
use url::{Position, Url};

/// Past these, the form isn't shown.
const MAX_FIELDS: usize = 50;
const MAX_OPTIONS: usize = 500;
/// A text holds at most this many characters, whatever the server says.
const MAX_TEXT: usize = 10_000;
/// An address longer than this isn't one to show the user.
const MAX_URL: usize = 4_000;

#[derive(Debug, Clone, PartialEq)]
pub struct Form {
    pub fields: Vec<Field>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Field {
    /// The key in the answer, as the server named it.
    pub name: String,
    /// What the user reads: the server's title, or else the name.
    pub title: String,
    pub description: Option<String>,
    pub required: bool,
    pub kind: Kind,
    /// The value it starts with: the server's default, when it fits the field.
    pub default: Option<Value>,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Kind {
    Text {
        min: Option<usize>,
        max: Option<usize>,
        /// A regular expression the text must contain a match of (JSON Schema's `pattern`):
        /// see [`ecmascript`] for the ones nobody checks.
        pattern: Option<String>,
        format: Option<Format>,
    },
    Number {
        integer: bool,
        min: Option<Number>,
        max: Option<Number>,
    },
    Boolean,
    /// One of the options.
    Choice {
        options: Vec<Choice>,
    },
    /// Some of the options.
    Choices {
        options: Vec<Choice>,
        min: Option<usize>,
        max: Option<usize>,
    },
}

/// An option: the value that goes back, and the words the user reads.
#[derive(Debug, Clone, PartialEq)]
pub struct Choice {
    pub value: String,
    pub label: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Format {
    Email,
    Uri,
    Date,
    DateTime,
}

impl Format {
    fn parse(text: &str) -> Option<Format> {
        match text {
            "email" => Some(Format::Email),
            "uri" => Some(Format::Uri),
            "date" => Some(Format::Date),
            "date-time" => Some(Format::DateTime),
            _ => None,
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Format::Email => "email",
            Format::Uri => "uri",
            Format::Date => "date",
            Format::DateTime => "date-time",
        }
    }
}

/// What is wrong with a field, in words for the user.
#[derive(Debug, Clone, PartialEq)]
pub struct Wrong {
    /// The field's [`Field::name`].
    pub field: String,
    pub message: String,
}

/// An answer that doesn't go: the question stays, and the user reads why.
#[derive(Debug, Clone, PartialEq)]
pub struct Refused {
    /// All of it in words, for who doesn't show the fields.
    pub error: String,
    /// Every field that is wrong, in the form's order; none if it isn't about the fields.
    pub fields: Vec<Wrong>,
}

impl Refused {
    /// For the interfaces that are pages (ui/src/lib/question/answer.ts).
    pub fn to_json(&self) -> Value {
        let fields: Vec<Value> = self
            .fields
            .iter()
            .map(|w| json!({ "field": w.field, "message": w.message }))
            .collect();
        json!({ "error": self.error, "fields": fields })
    }
}

impl From<&str> for Refused {
    fn from(error: &str) -> Refused {
        Refused {
            error: error.to_owned(),
            fields: vec![],
        }
    }
}

impl From<Vec<Wrong>> for Refused {
    fn from(fields: Vec<Wrong>) -> Refused {
        let messages: Vec<&str> = fields.iter().map(|w| w.message.as_str()).collect();
        Refused {
            error: messages.join(" "),
            fields,
        }
    }
}

impl Form {
    /// The form of a `requestedSchema`. No schema, or one without fields, is a form without
    /// fields: a plain confirmation.
    pub fn parse(schema: Option<&Value>) -> Result<Form, String> {
        let none = Form { fields: vec![] };
        let Some(schema) = schema.filter(|s| !s.is_null()) else {
            return Ok(none);
        };
        let Some(schema) = schema.as_object() else {
            return Err("the form isn't a JSON object".into());
        };
        if schema
            .get("type")
            .is_some_and(|t| t.as_str() != Some("object"))
        {
            return Err("the form isn't an object with fields".into());
        }
        let properties = match schema.get("properties") {
            None | Some(Value::Null) => return Ok(none),
            Some(Value::Object(properties)) => properties,
            Some(_) => return Err("the form's fields aren't an object".into()),
        };
        if properties.len() > MAX_FIELDS {
            return Err(format!("the form has more than {MAX_FIELDS} fields"));
        }
        let required: Vec<&str> = schema
            .get("required")
            .and_then(Value::as_array)
            .map(|names| names.iter().filter_map(Value::as_str).collect())
            .unwrap_or_default();
        let mut fields = Vec::new();
        for (name, node) in properties {
            let Some(node) = node.as_object() else {
                return Err(format!(
                    "the field “{}” isn't described",
                    clean(Some(name), 40)
                ));
            };
            let kind = kind_of(name, node)?;
            let title = text_of(node.get("title"), 80).unwrap_or_else(|| clean(Some(name), 80));
            let mut field = Field {
                name: name.clone(),
                title,
                description: text_of(node.get("description"), 300),
                required: required.contains(&name.as_str()),
                kind,
                default: None,
            };
            field.default = node
                .get("default")
                .filter(|d| !d.is_null())
                .and_then(|d| field.check(d).ok());
            fields.push(field);
        }
        Ok(Form { fields })
    }

    /// The answer as the server gets it: the fields it asked for and nothing else, each one
    /// as its field wants it. A required field left empty, or a value that doesn't fit, is an
    /// error the user reads: all of them at once.
    pub fn check(&self, content: &Map<String, Value>) -> Result<Map<String, Value>, Refused> {
        let mut checked = Map::new();
        let mut wrong = Vec::new();
        for field in &self.fields {
            let value = match content.get(&field.name).filter(|v| !empty(v)) {
                Some(value) => field.check(value),
                None if field.required => Err(format!("“{}” is required.", field.title)),
                None => continue,
            };
            match value {
                Ok(value) => {
                    checked.insert(field.name.clone(), value);
                }
                Err(message) => wrong.push(Wrong {
                    field: field.name.clone(),
                    message,
                }),
            }
        }
        if wrong.is_empty() {
            Ok(checked)
        } else {
            Err(wrong.into())
        }
    }

    /// The titles of the fields that look like they ask for a secret: a password, a key, a
    /// token, a card. A server must not ask for those in a form.
    pub fn secrets(&self) -> Vec<&str> {
        self.fields
            .iter()
            .filter(|f| looks_secret(&f.name) || looks_secret(&f.title))
            .map(|f| f.title.as_str())
            .collect()
    }

    pub fn to_json(&self) -> Value {
        json!({ "fields": self.fields.iter().map(Field::to_json).collect::<Vec<_>>() })
    }
}

impl Field {
    /// The value, if it fits the field: as the server will get it.
    pub fn check(&self, value: &Value) -> Result<Value, String> {
        let title = &self.title;
        match &self.kind {
            Kind::Text {
                min,
                max,
                pattern,
                format,
            } => {
                let Some(text) = value.as_str() else {
                    return Err(format!("“{title}” must be text."));
                };
                let length = text.chars().count();
                if min.is_some_and(|min| length < min) {
                    return Err(format!(
                        "“{title}” needs at least {} characters.",
                        min.unwrap_or(0)
                    ));
                }
                let max = max.unwrap_or(MAX_TEXT).min(MAX_TEXT);
                if length > max {
                    return Err(format!("“{title}” takes at most {max} characters."));
                }
                if let Some(pattern) = pattern
                    && let Some(regex) = ecmascript(pattern)
                    && !regex.is_match(text)
                {
                    return Err(format!("“{title}” isn't in the form the server expects."));
                }
                if let Some(format) = format
                    && !fits(*format, text)
                {
                    let what = match format {
                        Format::Email => "an email address",
                        Format::Uri => "an address (URI)",
                        Format::Date => "a date (YYYY-MM-DD)",
                        Format::DateTime => "a date and time",
                    };
                    return Err(format!("“{title}” must be {what}."));
                }
                Ok(Value::String(text.to_owned()))
            }
            // From a page it comes as the text typed: a number of JavaScript would round it.
            Kind::Number { integer, min, max } => {
                let text = match value {
                    Value::Number(number) => number.to_string(),
                    Value::String(text) => text.trim().to_owned(),
                    _ => String::new(),
                };
                if decimal(&text).is_none() {
                    return Err(format!("“{title}” must be a number."));
                }
                let Some(exact) = exact(&text) else {
                    return Err(format!(
                        "“{title}” can't be sent exactly as it is written: use fewer digits."
                    ));
                };
                if *integer && exact.is_f64() && exact.as_f64().is_some_and(|n| n.fract() != 0.0) {
                    return Err(format!("“{title}” must be a whole number."));
                }
                if let Some(min) = min
                    && less(&exact, min)
                {
                    return Err(format!("“{title}” must be at least {}.", written(min)));
                }
                if let Some(max) = max
                    && less(max, &exact)
                {
                    return Err(format!("“{title}” must be at most {}.", written(max)));
                }
                Ok(Value::Number(exact))
            }
            Kind::Boolean => value
                .as_bool()
                .map(Value::Bool)
                .ok_or_else(|| format!("“{title}” must be yes or no.")),
            Kind::Choice { options } => match value.as_str() {
                Some(chosen) if options.iter().any(|o| o.value == chosen) => {
                    Ok(Value::String(chosen.to_owned()))
                }
                _ => Err(format!("“{title}”: choose one of the options.")),
            },
            Kind::Choices { options, min, max } => {
                let Some(list) = value.as_array() else {
                    return Err(format!("“{title}”: choose among the options."));
                };
                let mut chosen: Vec<&str> = Vec::new();
                for item in list {
                    match item.as_str() {
                        Some(value) if options.iter().any(|o| o.value == value) => {
                            if !chosen.contains(&value) {
                                chosen.push(value);
                            }
                        }
                        _ => return Err(format!("“{title}”: choose among the options.")),
                    }
                }
                if let Some(min) = min
                    && chosen.len() < *min
                {
                    return Err(format!("“{title}”: choose at least {min}."));
                }
                if let Some(max) = max
                    && chosen.len() > *max
                {
                    return Err(format!("“{title}”: choose at most {max}."));
                }
                Ok(json!(chosen))
            }
        }
    }

    fn to_json(&self) -> Value {
        let mut field = json!({
            "name": self.name,
            "title": self.title,
            "description": self.description,
            "required": self.required,
            "default": match &self.default {
                Some(Value::Number(number)) => json!(written(number)),
                default => json!(default),
            },
        });
        let more = match &self.kind {
            Kind::Text {
                min,
                max,
                pattern,
                format,
            } => json!({
                "kind": "text",
                "min_length": min,
                "max_length": max.unwrap_or(MAX_TEXT).min(MAX_TEXT),
                "pattern": pattern,
                "format": format.map(Format::as_str),
            }),
            Kind::Number { integer, min, max } => json!({
                "kind": "number",
                "integer": integer,
                "minimum": min,
                "maximum": max,
            }),
            Kind::Boolean => json!({ "kind": "boolean" }),
            Kind::Choice { options } => {
                json!({ "kind": "choice", "options": options_json(options) })
            }
            Kind::Choices { options, min, max } => json!({
                "kind": "choices",
                "options": options_json(options),
                "min_items": min,
                "max_items": max,
            }),
        };
        if let (Value::Object(field), Value::Object(more)) = (&mut field, more) {
            field.extend(more);
        }
        field
    }
}

/// A web address the server asks the user to open: shown whole, with the site set apart,
/// and opened only when the user says so.
#[derive(Debug, Clone, PartialEq)]
pub struct Page {
    pub url: String,
    /// The address in three parts, so that the site stands out: «https://», «example.com»,
    /// «/connect?id=…». What comes before an «@» is in the first part: it isn't the site.
    pub before: String,
    pub host: String,
    pub after: String,
    /// Once opened, the command waits for the user to finish there (a server that answered
    /// it can't go on without it): then it runs again.
    pub wait: bool,
    /// What the user should know before opening it.
    pub warnings: Vec<String>,
}

impl Page {
    pub fn parse(address: &str, wait: bool) -> Result<Page, String> {
        let address = address.trim();
        if address.is_empty() {
            return Err("the request has no address".into());
        }
        if address.len() > MAX_URL {
            return Err("the address is too long".into());
        }
        let url = Url::parse(address).map_err(|_| "the address isn't a valid URL".to_owned())?;
        if !matches!(url.scheme(), "https" | "http") {
            return Err(format!(
                "Clak opens only web pages, not “{}:” addresses",
                clean(Some(url.scheme()), 20)
            ));
        }
        let Some(host) = url.host_str().map(str::to_owned) else {
            return Err("the address has no site".into());
        };
        let mut warnings = Vec::new();
        let bare = host.trim_start_matches('[').trim_end_matches(']');
        let loopback =
            bare == "localhost" || bare.parse::<IpAddr>().is_ok_and(|ip| ip.is_loopback());
        if url.scheme() == "http" && !loopback {
            warnings.push(
                "The page isn't encrypted (http): what you type there travels over the network in clear text."
                    .to_owned(),
            );
        }
        if host.split('.').any(|label| label.starts_with("xn--")) {
            warnings.push(format!(
                "The site's name is written with letters of other alphabets ({host}): make sure it is the site you expect."
            ));
        }
        if !url.username().is_empty() || url.password().is_some() {
            warnings.push(format!(
                "What comes before “@” in the address isn't the site: the site is {host}."
            ));
        }
        Ok(Page {
            before: url[..Position::BeforeHost].to_owned(),
            host: url[Position::BeforeHost..Position::AfterPort].to_owned(),
            after: url[Position::AfterPort..].to_owned(),
            url: url.to_string(),
            wait,
            warnings,
        })
    }

    pub fn to_json(&self) -> Value {
        json!({
            "url": self.url,
            "before": self.before,
            "host": self.host,
            "after": self.after,
            "wait": self.wait,
            "warnings": self.warnings,
        })
    }
}

/// A value that says nothing: absent, an empty text, an empty list.
fn empty(value: &Value) -> bool {
    match value {
        Value::Null => true,
        Value::String(text) => text.is_empty(),
        Value::Array(list) => list.is_empty(),
        _ => false,
    }
}

fn text_of(value: Option<&Value>, limit: usize) -> Option<String> {
    value
        .and_then(Value::as_str)
        .map(|text| clean(Some(text), limit))
        .filter(|text| !text.is_empty())
}

fn kind_of(name: &str, node: &Map<String, Value>) -> Result<Kind, String> {
    let unsupported = || {
        Err(format!(
            "the field “{}” asks for a kind of value Clak can't show",
            clean(Some(name), 40)
        ))
    };
    let count = |key: &str| {
        node.get(key)
            .and_then(Value::as_u64)
            .map(|n| usize::try_from(n).unwrap_or(usize::MAX))
    };
    let number = |key: &str| node.get(key).and_then(Value::as_number).cloned();
    match node.get("type").and_then(Value::as_str) {
        Some("string") => {
            if let Some(options) = titled(node.get("oneOf"))? {
                return Ok(Kind::Choice { options });
            }
            if let Some(options) = plain(node.get("enum"), node.get("enumNames"))? {
                return Ok(Kind::Choice { options });
            }
            Ok(Kind::Text {
                min: count("minLength"),
                max: count("maxLength"),
                pattern: node
                    .get("pattern")
                    .and_then(Value::as_str)
                    .map(str::to_owned),
                format: node
                    .get("format")
                    .and_then(Value::as_str)
                    .and_then(Format::parse),
            })
        }
        Some(kind @ ("number" | "integer")) => Ok(Kind::Number {
            integer: kind == "integer",
            min: number("minimum"),
            max: number("maximum"),
        }),
        Some("boolean") => Ok(Kind::Boolean),
        Some("array") => {
            let Some(items) = node.get("items").and_then(Value::as_object) else {
                return unsupported();
            };
            let options = match titled(items.get("anyOf").or_else(|| items.get("oneOf")))? {
                Some(options) => options,
                None => match plain(items.get("enum"), None)? {
                    Some(options) => options,
                    None => return unsupported(),
                },
            };
            Ok(Kind::Choices {
                options,
                min: count("minItems"),
                max: count("maxItems"),
            })
        }
        _ => unsupported(),
    }
}

/// Options given as `[{ "const": "#FF0000", "title": "Red" }, …]`.
fn titled(list: Option<&Value>) -> Result<Option<Vec<Choice>>, String> {
    let Some(list) = list else { return Ok(None) };
    let Some(list) = list.as_array() else {
        return Err("a list of options isn't a list".into());
    };
    let options = list
        .iter()
        .map(|item| {
            let value = item.get("const").and_then(Value::as_str)?;
            let label = text_of(item.get("title"), 80).unwrap_or_else(|| clean(Some(value), 80));
            Some(Choice {
                value: value.to_owned(),
                label,
            })
        })
        .collect::<Option<Vec<Choice>>>()
        .ok_or_else(|| "an option isn't a text with a title".to_owned())?;
    options_of(options).map(Some)
}

/// Options given as `["Red", "Green"]`, with the old `enumNames` for their labels.
fn plain(list: Option<&Value>, names: Option<&Value>) -> Result<Option<Vec<Choice>>, String> {
    let Some(list) = list else { return Ok(None) };
    let Some(list) = list.as_array() else {
        return Err("a list of options isn't a list".into());
    };
    let names: Vec<Option<&str>> = names
        .and_then(Value::as_array)
        .map(|n| n.iter().map(Value::as_str).collect())
        .unwrap_or_default();
    let options = list
        .iter()
        .enumerate()
        .map(|(i, item)| {
            let value = item.as_str()?;
            let label = names
                .get(i)
                .copied()
                .flatten()
                .map(|n| clean(Some(n), 80))
                .filter(|n| !n.is_empty())
                .unwrap_or_else(|| clean(Some(value), 80));
            Some(Choice {
                value: value.to_owned(),
                label,
            })
        })
        .collect::<Option<Vec<Choice>>>()
        .ok_or_else(|| "an option isn't a text".to_owned())?;
    options_of(options).map(Some)
}

/// At least one, not too many, each once.
fn options_of(options: Vec<Choice>) -> Result<Vec<Choice>, String> {
    if options.is_empty() {
        return Err("a list of options is empty".into());
    }
    if options.len() > MAX_OPTIONS {
        return Err(format!("a list has more than {MAX_OPTIONS} options"));
    }
    let mut kept: Vec<Choice> = Vec::new();
    for option in options {
        if !kept.iter().any(|k| k.value == option.value) {
            kept.push(option);
        }
    }
    Ok(kept)
}

fn options_json(options: &[Choice]) -> Value {
    options
        .iter()
        .map(|o| json!({ "value": o.value, "label": o.label }))
        .collect()
}

fn fits(format: Format, text: &str) -> bool {
    match format {
        Format::Email => {
            let mut parts = text.split('@');
            matches!(
                (parts.next(), parts.next(), parts.next()),
                (Some(user), Some(domain), None)
                    if !user.is_empty()
                        && domain.contains('.')
                        && !domain.starts_with('.')
                        && !domain.ends_with('.')
                        && !text.chars().any(char::is_whitespace)
            )
        }
        Format::Uri => Url::parse(text).is_ok(),
        Format::Date => chrono::NaiveDate::parse_from_str(text, "%Y-%m-%d").is_ok(),
        Format::DateTime => chrono::DateTime::parse_from_rfc3339(text).is_ok(),
    }
}

/// A server's `pattern`: ECMAScript, as JSON Schema says, written for this engine. There `\d`,
/// `\w` and `\b` are ASCII, `\s` and `.` have their own characters, and in a class `[`, `&` and
/// `~` are only themselves.
///
/// `None`, and then only the server checks the text, for what this engine doesn't have, because
/// it never backtracks: lookahead, lookbehind and backreferences. Also for a surrogate pair
/// written as two `\u`, `\0` and `\c`, `--` in a class, a pattern too large once compiled, and
/// one that isn't valid.
fn ecmascript(pattern: &str) -> Option<Regex> {
    let mut written = String::new();
    let mut class = false;
    let mut chars = pattern.chars().peekable();
    while let Some(c) = chars.next() {
        match c {
            '\\' => match (chars.next()?, class) {
                ('d', _) => written.push_str("[0-9]"),
                ('D', _) => written.push_str("[^0-9]"),
                ('w', _) => written.push_str("[0-9A-Za-z_]"),
                ('W', _) => written.push_str("[^0-9A-Za-z_]"),
                ('s', _) => written.push_str(r"[\s\x{FEFF}--\x{85}]"),
                ('S', _) => written.push_str(r"[^\s\x{FEFF}--\x{85}]"),
                ('b', false) => written.push_str(r"(?-u:\b)"),
                ('B', false) => written.push_str(r"(?-u:\B)"),
                // A backspace.
                ('b', true) => written.push_str(r"\x08"),
                (other, _) => written.extend(['\\', other]),
            },
            '[' if !class => {
                class = true;
                written.push('[');
                if chars.next_if_eq(&'^').is_some() {
                    written.push('^');
                }
                // Empty: nothing, or with `^` anything. Here the "]" would be one of its characters.
                if chars.next_if_eq(&']').is_some() {
                    class = false;
                    let any = written.ends_with('^');
                    written.truncate(written.len() - if any { 2 } else { 1 });
                    written.push_str(if any { r"[\s\S]" } else { r"[^\s\S]" });
                }
            }
            // An operator here, one end of a range there.
            '-' if class && chars.peek() == Some(&'-') => return None,
            '[' | '&' | '~' if class => written.extend(['\\', c]),
            ']' if class => {
                class = false;
                written.push(']');
            }
            // Alone it isn't ECMAScript: likely the end of a class of another engine.
            ']' => return None,
            '.' if !class => written.push_str(r"[^\n\r\x{2028}\x{2029}]"),
            _ => written.push(c),
        }
    }
    Regex::new(&written).ok()
}

/// A number written in decimal ("-1.50e3"): its sign, its digits without the zeros at the ends,
/// and the power of ten of the last one. The same for two texts that are the same number.
fn decimal(text: &str) -> Option<(bool, String, i64)> {
    let (negative, text) = match text.strip_prefix('-') {
        Some(text) => (true, text),
        None => (false, text.strip_prefix('+').unwrap_or(text)),
    };
    let (digits, power) = match text.split_once(['e', 'E']) {
        Some((digits, power)) => (digits, power.parse::<i64>().ok()?),
        None => (text, 0),
    };
    let (whole, fraction) = digits.split_once('.').unwrap_or((digits, ""));
    let digits = format!("{whole}{fraction}");
    if digits.is_empty() || !digits.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    let kept = digits.trim_end_matches('0');
    let zeros = (digits.len() - kept.len()) as i64;
    let kept = kept.trim_start_matches('0');
    if kept.is_empty() {
        return Some((false, String::new(), 0));
    }
    let power = power
        .checked_sub(fraction.len() as i64)?
        .checked_add(zeros)?;
    Some((negative, kept.to_owned(), power))
}

/// The number that goes to the server: whole when it is and fits, however it is written, otherwise
/// the nearest there is to `text`. `None` if that one doesn't leave with the same digits: it would be
/// another number, and nobody would know.
fn exact(text: &str) -> Option<Number> {
    let (negative, digits, power) = decimal(text)?;
    // With more zeros it wouldn't fit.
    if (0..20).contains(&power) {
        let sign = if negative { "-" } else { "" };
        let whole = format!(
            "{sign}{digits:0<width$}",
            width = (digits.len() + power as usize).max(1)
        );
        if let Ok(whole) = whole.parse::<i64>() {
            return Some(whole.into());
        }
        if let Ok(whole) = whole.parse::<u64>() {
            return Some(whole.into());
        }
    }
    let sent = Number::from_f64(text.parse().ok()?)?;
    (decimal(text) == decimal(&sent.to_string())).then_some(sent)
}

/// Whether `a < b`, by the digits they are written with: a float would round them.
fn less(a: &Number, b: &Number) -> bool {
    // The sign, then where the first digit stands, then the digits.
    let read = |n: &Number| {
        let (negative, digits, power) = decimal(&n.to_string()).unwrap_or_default();
        let sign = match (digits.is_empty(), negative) {
            (true, _) => 0,
            (_, true) => -1,
            _ => 1,
        };
        (sign, digits.len() as i64 + power, digits)
    };
    let (a, b) = (read(a), read(b));
    if a.0 < 0 && b.0 < 0 {
        (b.1, b.2) < (a.1, a.2)
    } else {
        a < b
    }
}

/// A number as people write it (5, not 5.0), with the digits it is checked and sent with.
fn written(number: &Number) -> String {
    let text = number.to_string();
    exact(&text).map_or(text, |n| n.to_string())
}

/// A field that asks for a secret: by the hub's names for them, and a PIN, a card's
/// number or its code.
fn looks_secret(text: &str) -> bool {
    if secret(text) {
        return true;
    }
    let lower = text.to_lowercase();
    let words: Vec<&str> = lower
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
        .collect();
    words
        .iter()
        .any(|w| matches!(*w, "pin" | "cvv" | "cvc" | "otp" | "iban"))
        || (words.contains(&"card") && words.iter().any(|w| matches!(*w, "number" | "code")))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn form(schema: Value) -> Form {
        Form::parse(Some(&schema)).unwrap()
    }

    fn map(value: Value) -> Map<String, Value> {
        value.as_object().unwrap().clone()
    }

    #[test]
    fn every_kind_of_field_is_read_in_the_server_s_order() {
        let form = form(json!({
            "type": "object",
            "properties": {
                "name": { "type": "string", "title": "Display name", "description": "Shown to others", "minLength": 3, "maxLength": 50, "pattern": "^[A-Za-z]+$", "default": "Ada" },
                "email": { "type": "string", "format": "email" },
                "age": { "type": "integer", "minimum": 18, "maximum": 130, "default": 30 },
                "ratio": { "type": "number", "minimum": 0, "maximum": 1 },
                "news": { "type": "boolean", "default": false },
                "color": { "type": "string", "enum": ["Red", "Green", "Blue"], "default": "Red" },
                "hex": { "type": "string", "oneOf": [{ "const": "#FF0000", "title": "Red" }, { "const": "#00FF00", "title": "Green" }] },
                "old": { "type": "string", "enum": ["a", "b"], "enumNames": ["Option A", "Option B"] },
                "many": { "type": "array", "minItems": 1, "maxItems": 2, "items": { "type": "string", "enum": ["x", "y", "z"] }, "default": ["x"] },
                "titled": { "type": "array", "items": { "anyOf": [{ "const": "1", "title": "One" }, { "const": "2", "title": "Two" }] } },
            },
            "required": ["name", "email"],
        }));
        let names: Vec<&str> = form.fields.iter().map(|f| f.name.as_str()).collect();
        assert_eq!(
            names,
            [
                "name", "email", "age", "ratio", "news", "color", "hex", "old", "many", "titled"
            ]
        );
        let name = &form.fields[0];
        assert_eq!(name.title, "Display name");
        assert_eq!(name.description.as_deref(), Some("Shown to others"));
        assert!(name.required && form.fields[1].required && !form.fields[2].required);
        assert_eq!(name.default, Some(json!("Ada")));
        assert_eq!(form.fields[2].default, Some(json!(30)));
        assert_eq!(form.fields[4].default, Some(json!(false)));
        assert!(matches!(
            form.fields[1].kind,
            Kind::Text {
                format: Some(Format::Email),
                ..
            }
        ));
        assert!(matches!(
            form.fields[2].kind,
            Kind::Number { integer: true, .. }
        ));
        let Kind::Choice { options } = &form.fields[6].kind else {
            panic!()
        };
        assert_eq!(
            (options[0].value.as_str(), options[0].label.as_str()),
            ("#FF0000", "Red")
        );
        let Kind::Choice { options } = &form.fields[7].kind else {
            panic!()
        };
        assert_eq!(options[1].label, "Option B");
        assert!(matches!(
            form.fields[8].kind,
            Kind::Choices {
                min: Some(1),
                max: Some(2),
                ..
            }
        ));
        assert_eq!(form.fields[8].default, Some(json!(["x"])));
        let Kind::Choices { options, .. } = &form.fields[9].kind else {
            panic!()
        };
        assert_eq!(options[1].label, "Two");
        let json = form.to_json();
        assert_eq!(json["fields"][0]["kind"], "text");
        assert_eq!(json["fields"][1]["format"], "email");
        assert_eq!(json["fields"][6]["options"][1]["label"], "Green");
    }

    #[test]
    fn no_schema_is_a_plain_confirmation_and_others_are_refused() {
        assert!(Form::parse(None).unwrap().fields.is_empty());
        assert!(
            form(json!({ "type": "object", "properties": {} }))
                .fields
                .is_empty()
        );
        for schema in [
            json!("text"),
            json!({ "type": "array" }),
            json!({ "properties": { "a": { "type": "object" } } }),
            json!({ "properties": { "a": { "type": "array", "items": { "type": "object" } } } }),
            json!({ "properties": { "a": { "type": "string", "enum": [] } } }),
            json!({ "properties": { "a": { "type": "string", "enum": [1, 2] } } }),
            json!({ "properties": { "a": {} } }),
        ] {
            assert!(Form::parse(Some(&schema)).is_err(), "{schema}");
        }
    }

    #[test]
    fn a_default_that_does_not_fit_is_dropped() {
        let form = form(json!({ "properties": {
            "n": { "type": "integer", "maximum": 5, "default": 9 },
            "c": { "type": "string", "enum": ["a"], "default": "b" },
        }}));
        assert_eq!(form.fields[0].default, None);
        assert_eq!(form.fields[1].default, None);
    }

    #[test]
    fn the_answer_is_checked_field_by_field() {
        let form = form(json!({
            "properties": {
                "name": { "type": "string", "title": "Name", "minLength": 2, "maxLength": 5, "pattern": "^[a-z]+$" },
                "zip": { "type": "string", "pattern": r"^\d{5}$" },
                "email": { "type": "string", "format": "email" },
                "day": { "type": "string", "format": "date" },
                "when": { "type": "string", "format": "date-time" },
                "site": { "type": "string", "format": "uri" },
                "age": { "type": "integer", "minimum": 18 },
                "share": { "type": "number", "maximum": 1 },
                "news": { "type": "boolean" },
                "color": { "type": "string", "enum": ["red", "blue"] },
                "tags": { "type": "array", "items": { "enum": ["a", "b", "c"] }, "maxItems": 2 },
            },
            "required": ["name"],
        }));
        let checked = form
            .check(&map(json!({
                "name": "ada", "email": "ada@example.com", "day": "2026-11-16",
                "when": "2026-11-16T10:30:00+01:00", "site": "https://example.com",
                "age": 30.0, "share": 0.5, "news": true, "color": "blue", "tags": ["a", "c", "a"],
                "extra": "dropped",
            })))
            .unwrap();
        assert_eq!(
            Value::Object(checked),
            json!({
                "name": "ada", "email": "ada@example.com", "day": "2026-11-16",
                "when": "2026-11-16T10:30:00+01:00", "site": "https://example.com",
                "age": 30, "share": 0.5, "news": true, "color": "blue", "tags": ["a", "c"],
            })
        );
        let wrong = |answer: Value| form.check(&map(answer)).unwrap_err().error;
        assert_eq!(wrong(json!({})), "“Name” is required.");
        assert_eq!(wrong(json!({ "name": "" })), "“Name” is required.");
        assert!(wrong(json!({ "name": "a" })).contains("at least 2"));
        assert!(wrong(json!({ "name": "abcdef" })).contains("at most 5"));
        assert!(wrong(json!({ "name": "AB" })).contains("form the server expects"));
        assert!(
            wrong(json!({ "name": "ab", "zip": "１２３４５" })).contains("form the server expects")
        );
        assert!(wrong(json!({ "name": "ab", "email": "no" })).contains("email"));
        assert!(wrong(json!({ "name": "ab", "day": "16/11/2026" })).contains("date"));
        assert!(
            wrong(json!({ "name": "ab", "when": "2026-11-16 10:30" })).contains("date and time")
        );
        assert!(wrong(json!({ "name": "ab", "site": "not a uri" })).contains("URI"));
        assert!(wrong(json!({ "name": "ab", "age": 17 })).contains("at least 18"));
        assert!(wrong(json!({ "name": "ab", "age": 20.5 })).contains("whole number"));
        assert!(wrong(json!({ "name": "ab", "share": 2 })).contains("at most 1"));
        assert!(wrong(json!({ "name": "ab", "news": "yes" })).contains("yes or no"));
        assert!(wrong(json!({ "name": "ab", "color": "green" })).contains("one of the options"));
        assert!(wrong(json!({ "name": "ab", "tags": ["a", "b", "c"] })).contains("at most 2"));
        assert!(wrong(json!({ "name": "ab", "tags": ["d"] })).contains("among the options"));
        // Optional and empty: left out.
        assert_eq!(
            Value::Object(
                form.check(&map(json!({ "name": "ab", "email": "", "tags": [] })))
                    .unwrap()
            ),
            json!({ "name": "ab" })
        );
    }

    #[test]
    fn every_wrong_field_is_told_by_name_in_the_form_s_order() {
        let form = form(json!({
            "properties": {
                "name": { "type": "string", "title": "Name" },
                "age": { "type": "integer", "title": "Age", "minimum": 18 },
                "city": { "type": "string", "title": "City" },
                "email": { "type": "string", "title": "Email", "format": "email" },
            },
            "required": ["name", "email"],
        }));
        let refused = form
            .check(&map(
                json!({ "email": "no", "age": 3, "city": "Rome", "other": 1 }),
            ))
            .unwrap_err();
        assert_eq!(
            refused.to_json(),
            json!({
                "error": "“Name” is required. “Age” must be at least 18. “Email” must be an email address.",
                "fields": [
                    { "field": "name", "message": "“Name” is required." },
                    { "field": "age", "message": "“Age” must be at least 18." },
                    { "field": "email", "message": "“Email” must be an email address." },
                ],
            })
        );
        // Not about the fields.
        assert_eq!(
            Refused::from("Open the page first.").to_json(),
            json!({ "error": "Open the page first.", "fields": [] })
        );
    }

    #[test]
    fn a_number_goes_exact_or_not_at_all() {
        let form = form(json!({ "properties": {
            "n": { "type": "number", "title": "N" },
            "id": { "type": "integer", "title": "Id" },
        }}));
        let check = |field: usize, value: Value| form.fields[field].check(&value);
        for (typed, goes) in [
            ("36", json!(36)),
            ("-0.5", json!(-0.5)),
            (".5", json!(0.5)),
            ("0.10", json!(0.1)),
            ("1.5e3", json!(1500)),
            ("1e21", json!(1e21)),
            ("0.000", json!(0)),
            ("-0", json!(0)),
            ("+2", json!(2)),
            ("+0.5", json!(0.5)),
            ("9007199254740993", json!(9007199254740993_i64)),
            ("18446744073709551615", json!(u64::MAX)),
        ] {
            assert_eq!(check(0, json!(typed)), Ok(goes), "{typed}");
        }
        // What passes is what leaves: the hub reads it again when it gets there.
        for typed in [
            "123456789012345.62",
            "123456789012345.63",
            "0.3",
            "1e21",
            "5e-324",
            "1.7976931348623157e308",
        ] {
            if let Ok(goes) = check(0, json!(typed)) {
                assert_eq!(decimal(typed), decimal(&goes.to_string()), "{typed}");
                assert_eq!(check(0, goes.clone()), Ok(goes), "{typed}");
            }
        }
        assert_eq!(check(1, json!("3e1")), Ok(json!(30)));
        assert_eq!(check(1, json!(30.0)), Ok(json!(30)));
        for lost in [
            "1e-500",
            "1e500",
            "123456789012345678901",
            "0.1234567890123456789",
            "9007199254740993.5",
        ] {
            let problem = check(0, json!(lost)).unwrap_err();
            assert!(problem.contains("exactly"), "{lost}: {problem}");
        }
        for wrong in [
            json!("inf"),
            json!("NaN"),
            json!("1x"),
            json!("."),
            json!("1e"),
            json!("+-2"),
            json!("++2"),
            json!(true),
        ] {
            assert_eq!(check(0, wrong), Err("“N” must be a number.".into()));
        }
        assert_eq!(
            check(1, json!("1.5")),
            Err("“Id” must be a whole number.".into())
        );
    }

    #[test]
    fn a_whole_number_meets_a_whole_limit_without_rounding() {
        let form = form(json!({ "properties": {
            "n": { "type": "integer", "title": "N", "minimum": -9007199254740992_i64, "maximum": 9007199254740992_i64 },
            "big": { "type": "number", "title": "Big", "maximum": 1e19 },
            "half": { "type": "number", "title": "Half", "minimum": 0.5, "maximum": u64::MAX },
        }}));
        let check = |field: usize, typed: &str| form.fields[field].check(&json!(typed)).err();
        for fits in ["9007199254740992", "-9007199254740992", "0"] {
            assert_eq!(check(0, fits), None, "{fits}");
        }
        assert_eq!(
            check(0, "9007199254740993"),
            Some("“N” must be at most 9007199254740992.".into())
        );
        assert_eq!(
            check(0, "-9007199254740993"),
            Some("“N” must be at least -9007199254740992.".into())
        );
        assert_eq!(check(1, "9999999999999999999"), None);
        assert!(check(1, "10000000000000000001").is_some());
        assert_eq!(check(2, "18446744073709551615"), None);
        assert!(check(2, "0.4").unwrap().contains("at least 0.5"));
    }

    #[test]
    fn a_number_is_the_same_shown_checked_and_sent() {
        for default in [
            json!(123456789012345.62),
            json!(123456789012345.63),
            json!(1.152921504606847e18),
            json!(1e21),
            json!(-2.5e-9),
            json!(5.0),
            json!(u64::MAX),
        ] {
            let form =
                form(json!({ "properties": { "n": { "type": "number", "default": default } }}));
            let shown = form.to_json()["fields"][0]["default"].clone();
            let sent = form.fields[0].check(&shown);
            assert_eq!(
                sent.as_ref().map(|n| n.as_f64()),
                Ok(default.as_f64()),
                "{shown}"
            );
            assert_eq!(
                decimal(shown.as_str().unwrap()),
                decimal(&sent.unwrap().to_string())
            );
        }
        // However it is written: 2^60 is 1152921504606846976, and prints as …7000.
        let form = form(json!({ "properties": {
            "n": { "type": "integer", "title": "N", "maximum": 1152921504606846980_i64 },
            "m": { "type": "number", "title": "M", "minimum": -0.1, "maximum": 1e21 },
        }}));
        let check = |field: usize, typed: &str| form.fields[field].check(&json!(typed));
        for over in [
            "1152921504606847000",
            "1152921504606847000.0",
            "1152921504606847e3",
            "1.152921504606847e18",
        ] {
            assert_eq!(
                check(0, over),
                Err("“N” must be at most 1152921504606846980.".into()),
                "{over}"
            );
        }
        assert_eq!(
            check(0, "1152921504606846979.0"),
            Ok(json!(1152921504606846979_i64))
        );
        for (typed, fits) in [
            ("-0.1", true),
            ("-0.09", true),
            ("-0.11", false),
            ("-3", false),
            ("0", true),
            ("1e21", true),
            ("1e22", false),
            ("9.99e20", true),
        ] {
            assert_eq!(check(1, typed).is_ok(), fits, "{typed}");
        }
        assert!(check(1, "1e999999999999").unwrap_err().contains("exactly"));
    }

    #[test]
    fn a_numeric_default_reaches_the_page_with_all_its_digits() {
        let form = form(json!({ "properties": {
            "id": { "type": "integer", "default": 9007199254740993_i64 },
            "share": { "type": "number", "default": 0.5 },
            "round": { "type": "number", "default": 2.0 },
        }}));
        let fields = form.to_json()["fields"].clone();
        assert_eq!(fields[0]["default"], "9007199254740993");
        assert_eq!(fields[1]["default"], "0.5");
        assert_eq!(fields[2]["default"], "2");
        let back = form
            .check(&map(json!({ "id": fields[0]["default"] })))
            .unwrap();
        assert_eq!(back["id"], json!(9007199254740993_i64));
        // The hub checks once more what the interface gives it.
        assert_eq!(form.check(&back).unwrap(), back);
    }

    #[test]
    fn a_pattern_is_read_as_ecmascript() {
        let takes = |pattern: &str, text: &str| ecmascript(pattern).unwrap().is_match(text);
        for (pattern, yes, no) in [
            (r"^\d{5}$", "12345", "１２３４５"),
            (r"^\D$", "１", "1"),
            (r"^\w+$", "o_1", "ö"),
            (r"^\W$", "ö", "o"),
            (r"^[\w.-]+$", "a-b.c", "a-ö"),
            (r"^[^\d]$", "１", "1"),
            // Beside "ö" ECMAScript sees a word's end.
            (r"^caf\b", "cafö", "cafe"),
            (r"^caf\B", "cafe", "cafö"),
            (r"^\s$", "\u{feff}", "\u{85}"),
            (r"^\S$", "\u{85}", "\u{a0}"),
            (r"^.$", "é", "\u{2028}"),
            (r"^[[&&a]$", "[", "b"),
            (r"^[a~~b]$", "~", "c"),
            (r"^[^]$", "\n", ""),
            (r"^(x|[])$", "x", "]"),
            (r"^\[a\]\/\.$", "[a]/.", "a]/."),
            (r"^\\d$", r"\d", "1"),
            (r"^\p{Lu}\u00e9\u{e9}$", "Ééé", "ééé"),
        ] {
            assert!(takes(pattern, yes), "{pattern} takes {yes:?}");
            assert!(!takes(pattern, no), "{pattern} refuses {no:?}");
        }
        for unchecked in [
            r"^(?=.*\d).+$",
            r"(?<!a)b",
            r"(a)\1",
            r"\ud83d\ude00",
            "[[:alpha:]]",
            "[+--]",
            "(",
            "a\\",
        ] {
            assert!(ecmascript(unchecked).is_none(), "{unchecked}");
        }
    }

    #[test]
    fn fields_that_ask_for_secrets_are_told() {
        let form = form(json!({ "properties": {
            "username": { "type": "string" },
            "password": { "type": "string" },
            "key": { "type": "string", "title": "API key" },
            "pin": { "type": "string", "title": "PIN" },
            "card": { "type": "string", "title": "Card number" },
            "keyword": { "type": "string" },
        }}));
        assert_eq!(
            form.secrets(),
            ["password", "API key", "PIN", "Card number"]
        );
    }

    #[test]
    fn a_page_is_shown_with_its_site_apart() {
        let page = Page::parse("https://mcp.example.com/connect?id=1", true).unwrap();
        assert_eq!(page.before, "https://");
        assert_eq!(page.host, "mcp.example.com");
        assert_eq!(page.after, "/connect?id=1");
        assert!(page.wait && page.warnings.is_empty());

        let page = Page::parse("https://google.com@evil.example:8443/x", false).unwrap();
        assert_eq!(page.before, "https://google.com@");
        assert_eq!(page.host, "evil.example:8443");
        assert!(page.warnings[0].contains("the site is evil.example"));

        let page = Page::parse("http://xn--80ak6aa92e.com/", false).unwrap();
        assert_eq!(page.warnings.len(), 2, "{:?}", page.warnings);
        assert!(
            Page::parse("http://localhost:3000/", false)
                .unwrap()
                .warnings
                .is_empty()
        );
        assert!(
            Page::parse("http://[::1]/", false)
                .unwrap()
                .warnings
                .is_empty()
        );

        for wrong in ["", "javascript:alert(1)", "file:///etc/passwd", "not a url"] {
            assert!(Page::parse(wrong, false).is_err(), "{wrong}");
        }
    }
}
