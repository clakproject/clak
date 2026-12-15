//! MCP discovery uses only user configuration files and keeps secrets out of the panel.

mod common;

use clak_setup::clients::import::{self, Server};
use common::Sandbox;
use std::collections::BTreeMap;

#[cfg(windows)]
const DESKTOP: &str = "appdata/Claude/claude_desktop_config.json";
#[cfg(not(windows))]
const DESKTOP: &str = "home/Library/Application Support/Claude/claude_desktop_config.json";
#[cfg(windows)]
const VSCODE: &str = "appdata/Code/User/mcp.json";
#[cfg(not(windows))]
const VSCODE: &str = "home/Library/Application Support/Code/User/mcp.json";
const CURSOR: &str = "home/.cursor/mcp.json";

#[test]
fn nothing_configured_finds_nothing() {
    let sandbox = Sandbox::new();
    assert!(import::found(&sandbox.places).is_empty());
}

#[test]
fn programs_and_addresses_from_the_three_apps_without_clak() {
    let sandbox = Sandbox::new();
    sandbox.write(
        DESKTOP,
        r#"{ "mcpServers": {
            "clak": { "command": "/Applications/Clak.app/Contents/MacOS/clak-shim" },
            "files": { "command": "npx", "args": ["-y", "@modelcontextprotocol/server-filesystem", "/work"],
                       "env": { "DEBUG": "1" } }
        }, "preferences": {} }"#,
    );
    sandbox.write(
        CURSOR,
        r#"{ "mcpServers": {
            "linear": { "url": "https://mcp.linear.app/mcp", "headers": { "Authorization": "Bearer sk-123" } },
            "shim": { "command": "C:\\Program Files\\Clak\\clak-shim.exe" }
        } }"#,
    );
    sandbox.write(
        VSCODE,
        "{\n  // My servers\n  \"servers\": {\n    \"github\": { \"type\": \"http\", \"url\": \"https://api.githubcopilot.com/mcp/\" },\n  },\n}\n",
    );
    let all = import::found(&sandbox.places);
    let keys: Vec<String> = all
        .iter()
        .map(|f| format!("{}/{}", f.source, f.name))
        .collect();
    assert_eq!(
        keys,
        ["Claude Desktop/files", "VS Code/github", "Cursor/linear"]
    );
    assert_eq!(
        all[0].server,
        Server::Program {
            program: "npx".into(),
            args: vec![
                "-y".into(),
                "@modelcontextprotocol/server-filesystem".into(),
                "/work".into()
            ],
            env: BTreeMap::from([("DEBUG".to_owned(), "1".to_owned())]),
        }
    );
    assert_eq!(
        all[2].server,
        Server::Address {
            url: "https://mcp.linear.app/mcp".into(),
            token: Some("sk-123".into()),
        }
    );
    assert!(all.iter().all(|f| f.problem.is_none()));
}

#[test]
fn the_panel_sees_the_names_not_the_values() {
    let sandbox = Sandbox::new();
    sandbox.write(
        CURSOR,
        r#"{ "mcpServers": {
            "db": { "command": "db-mcp", "env": { "DB_PASSWORD": "hunter2" } },
            "api": { "url": "https://example.com/mcp", "headers": { "Authorization": "Bearer secret-token" } }
        } }"#,
    );
    let text = import::found(&sandbox.places)
        .iter()
        .map(|f| f.to_json().to_string())
        .collect::<String>();
    assert!(text.contains("DB_PASSWORD"));
    assert!(!text.contains("hunter2"));
    assert!(!text.contains("secret-token"));
}

#[test]
fn what_clak_cant_take_as_it_is_says_why() {
    let sandbox = Sandbox::new();
    sandbox.write(
        VSCODE,
        r#"{ "inputs": [{ "id": "token", "type": "promptString" }], "servers": {
            "asks": { "type": "stdio", "command": "x-mcp", "env": { "TOKEN": "${input:token}" } },
            "header": { "type": "http", "url": "https://example.com/mcp", "headers": { "X-Api-Key": "k" } },
            "file": { "type": "stdio", "command": "y-mcp", "envFile": "${workspaceFolder}/.env" },
            "fine": { "type": "stdio", "command": "z-mcp" }
        } }"#,
    );
    let all = import::found(&sandbox.places);
    let problem = |name: &str| all.iter().find(|f| f.name == name).unwrap().problem.clone();
    assert!(problem("asks").unwrap().contains("${…}"));
    assert!(problem("header").unwrap().contains("X-Api-Key"));
    assert!(problem("file").unwrap().contains("file"));
    assert_eq!(problem("fine"), None);
}

#[test]
fn a_file_that_isnt_json_is_skipped() {
    let sandbox = Sandbox::new();
    sandbox.write(CURSOR, "{ not json");
    sandbox.write(
        DESKTOP,
        r#"{ "mcpServers": { "a": { "command": "a-mcp" } } }"#,
    );
    let keys: Vec<String> = import::found(&sandbox.places)
        .iter()
        .map(|f| format!("{}/{}", f.source, f.name))
        .collect();
    assert_eq!(keys, ["Claude Desktop/a"]);
}

#[test]
fn all_client_profiles_share_the_same_discovery_rules() {
    let sandbox = Sandbox::new();
    sandbox.write(
        "home/.claude.json",
        r#"{
        "mcpServers":{"local":{"command":"local-bridge"}},
        "projects":{"/work":{"mcpServers":{"project":{"command":"project-bridge"}}}}
    }"#,
    );
    sandbox.write(
        "home/.codeium/windsurf/mcp_config.json",
        r#"{"mcpServers":{"editor":{"serverUrl":"http://127.0.0.1:7777/mcp"}}}"#,
    );
    sandbox.write("home/.gemini/settings.json",
        r#"{"mcpServers":{"remote":{"httpUrl":"https://example.com/mcp"},"off":{"disabled":true,"command":"no"}}}"#);
    sandbox.write(
        "home/.lmstudio/mcp.json",
        r#"{"mcpServers":{"model":{"command":"model-server"},"self":{"command":"CLAK-SHIM.EXE"}}}"#,
    );
    let file = sandbox.write_bom(
        "home/.codex/config.toml",
        r#"
        [mcp_servers.docs]
        command = "node"
        args = ["server.js", "two words"]
        [mcp_servers.docs.env]
        API_KEY = "local-value"
        [mcp_servers.api]
        url = "https://example.org/tools"
        http_headers = { Authorization = "Bearer remote-value" }
        [mcp_servers.off]
        command = "no"
        enabled = false
        [mcp_servers.clak]
        command = "clak-shim"
    "#,
    );
    let original = std::fs::read(&file).unwrap();
    let all = import::found(&sandbox.places);
    assert_eq!(std::fs::read(file).unwrap(), original);
    assert_eq!(
        all.iter()
            .map(|f| (&*f.source, &*f.name))
            .collect::<Vec<_>>(),
        [
            ("Claude Code", "local"),
            ("Windsurf", "editor"),
            ("Gemini CLI", "remote"),
            ("Codex", "api"),
            ("Codex", "docs"),
            ("LM Studio", "model"),
        ]
    );
    assert!(all.iter().all(|f| f.problem.is_none()));
    assert_eq!(
        all[3].server,
        Server::Address {
            url: "https://example.org/tools".into(),
            token: Some("remote-value".into())
        }
    );
    assert_eq!(
        all[4].server,
        Server::Program {
            program: "node".into(),
            args: vec!["server.js".into(), "two words".into()],
            env: BTreeMap::from([("API_KEY".into(), "local-value".into())])
        }
    );
    for f in &all {
        assert!(!f.to_json().to_string().contains("-value"));
    }
}

#[test]
fn the_selection_expires_when_the_command_or_secrets_change() {
    let sandbox = Sandbox::new();
    let key = |program: &str, secret: &str| {
        let config =
            serde_json::json!({"mcpServers":{"test":{"command": program,"env": {"TOKEN":secret}}}});
        sandbox.write(CURSOR, &config.to_string());
        import::found(&sandbox.places)[0].key()
    };
    let original = key("original", "first");
    assert_eq!(original, key("original", "first"));
    assert_ne!(original, key("changed", "first"));
    assert_ne!(original, key("original", "second"));
}

#[test]
fn client_specific_options_and_inline_secrets_require_manual_setup() {
    let sandbox = Sandbox::new();
    sandbox.write(
        "home/.codex/config.toml",
        r#"
        [mcp_servers.api]
        url = "http://localhost:8765/mcp"
        bearer_token_env_var = "DO_NOT_RESOLVE"
        [mcp_servers.local]
        command = "local"
        disabled_tools = ["write"]
    "#,
    );
    sandbox.write(
        CURSOR,
        r#"{"mcpServers":{
        "query":{"url":"http://localhost/mcp?key=private-value"},
        "user":{"url":"https://me:private-value@example.org/mcp"},
        "flag":{"command":"node","args":["app.js","--api-key","private-value"]},
        "inline":{"command":"node --token=private-value"},
        "shell":{"command":"sh","args":["-c","KEY=private-value start"]},
        "header":{"command":"local","args":["--header","X-Api-Key: private-value"]},
        "address":{"command":"node","args":["--server=https://name:private-value@localhost/mcp"]},
        "malformed":{"command":"node","env":["private-value"]},
        "headers":{"url":"http://localhost/mcp","headers":["private-value"]}
    }}"#,
    );
    let all = import::found(&sandbox.places);
    assert_eq!(all.len(), 11);
    for f in all {
        assert!(f.problem.is_some());
        assert!(!f.to_json().to_string().contains("private-value"));
    }
}

#[test]
fn a_package_name_that_ends_in_token_is_an_ordinary_argument() {
    let sandbox = Sandbox::new();
    sandbox.write(
        CURSOR,
        r#"{"mcpServers":{"one":{"command":"npx","args":["-y","@local/token"]}}}"#,
    );
    let all = import::found(&sandbox.places);
    assert_eq!(all[0].problem, None);
    assert_eq!(all[0].to_json()["args"][1], "@local/token");
}

#[test]
fn a_deep_or_oversized_profile_does_not_prevent_other_profiles_from_loading() {
    let sandbox = Sandbox::new();
    sandbox.write(CURSOR, r#"{"mcpServers":{"one":{"command":"local"}}}"#);
    for data in [
        format!("nested = {}1{}", "[".repeat(256), "]".repeat(256)),
        format!("[{}server]", "deep.".repeat(256)),
        format!("config = {}0{}", "{ key = ".repeat(256), "}".repeat(256)),
    ] {
        sandbox.write("home/.codex/config.toml", &data);
        let all = import::found(&sandbox.places);
        assert_eq!(all.len(), 1);
        assert_eq!(all[0].name, "one");
    }
    let path = sandbox.write(DESKTOP, r#"{"mcpServers":{"huge":{"command":"x"}}}"#);
    std::fs::OpenOptions::new()
        .write(true)
        .open(path)
        .unwrap()
        .set_len(9 * 1024 * 1024)
        .unwrap();
    assert_eq!(import::found(&sandbox.places).len(), 1);
}

#[test]
fn custom_profiles_and_broken_files_do_not_mix() {
    let sandbox = Sandbox::new();
    let places = sandbox.places.with_environment(BTreeMap::from([
        (
            "CODEX_HOME".into(),
            sandbox.path("custom").display().to_string(),
        ),
        (
            "CLAUDE_CONFIG_DIR".into(),
            sandbox.path("custom").display().to_string(),
        ),
    ]));
    sandbox.write(
        "home/.codex/config.toml",
        "[mcp_servers.other]\ncommand='other'",
    );
    sandbox.write(
        "custom/config.toml",
        "[mcp_servers.active]\ncommand='active'",
    );
    sandbox.write(
        "custom/.claude.json",
        r#"{"mcpServers":{"one":{"command":"one"}}}"#,
    );
    assert_eq!(import::found(&places).len(), 2);
    sandbox.write("custom/config.toml", "[invalid");
    let all = import::found(&places);
    assert_eq!(all.len(), 1);
    assert_eq!(all[0].name, "one");
}
