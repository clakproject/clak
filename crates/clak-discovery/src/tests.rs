//! Local discovery in a temporary home. The tests never inspect the real client profiles.

use super::*;
use std::path::{Path, PathBuf};

struct Sandbox {
    root: PathBuf,
    places: Places,
}

impl Sandbox {
    fn new() -> Self {
        let root =
            std::env::temp_dir().join(format!("clak-discovery-{}", clak_wire::json::random_hex(8)));
        let places = Places::new(
            root.join("home"),
            root.join("appdata"),
            root.join("localappdata"),
            BTreeMap::new(),
        );
        Self { root, places }
    }

    fn path(&self, relative: &str) -> PathBuf {
        self.root.join(relative)
    }

    fn write(&self, relative: &str, text: &str) -> PathBuf {
        let path = self.path(relative);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, text).unwrap();
        path
    }
}

impl Drop for Sandbox {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.root);
    }
}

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
    assert!(profiles(&sandbox.places).is_empty());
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
    let all = profiles(&sandbox.places);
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
    let text = profiles(&sandbox.places)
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
    let all = profiles(&sandbox.places);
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
    let keys: Vec<String> = profiles(&sandbox.places)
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
    let file = sandbox.write(
        "home/.codex/config.toml",
        r#"﻿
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
    let all = profiles(&sandbox.places);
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
        profiles(&sandbox.places)[0].key()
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
    let all = profiles(&sandbox.places);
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
    let all = profiles(&sandbox.places);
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
        let all = profiles(&sandbox.places);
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
    assert_eq!(profiles(&sandbox.places).len(), 1);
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
    assert_eq!(profiles(&places).len(), 2);
    sandbox.write("custom/config.toml", "[invalid");
    let all = profiles(&places);
    assert_eq!(all.len(), 1);
    assert_eq!(all[0].name, "one");
}

#[test]
fn import_checks_the_command_before_the_user_selects_it() {
    let server = |arg: &str| Server::Program {
        program: "node".to_string(),
        args: vec![arg.to_string()],
        env: BTreeMap::new(),
    };
    assert!(import_problem("Local", &server("My Files/mcp.js")).is_none());
    assert!(import_problem("Local", &server("a\0b")).is_some());
    assert!(import_problem("Local", &server(&"a".repeat(4096))).is_some());
}

#[test]
fn a_mac_app_can_offer_mcp_without_a_client_profile() {
    let sandbox = Sandbox::new();
    let roots = [sandbox.path("Applications")];
    let mut found = vec![];
    sandbox.write("Applications/Xcode.app/Contents/Info.plist", "");
    installed::mac_apps(&sandbox.places, &roots, &mut found);
    assert!(found.is_empty());

    sandbox.write(
        "Applications/Xcode.app/Contents/Developer/usr/bin/mcpbridge",
        "",
    );
    sandbox.write("Applications/Figma.app/Contents/MacOS/Figma", "");
    installed::mac_apps(&sandbox.places, &roots, &mut found);
    assert_eq!(found.len(), 2);
    let xcode = found[0].to_json();
    assert_eq!(xcode["program"], "/usr/bin/xcrun");
    assert_eq!(xcode["args"], json!(["mcpbridge"]));
    assert_eq!(xcode["evidence"], "app");
    assert_eq!(xcode["env"], json!(["DEVELOPER_DIR"]));
    assert_eq!(found[1].to_json()["url"], FIGMA.1);
    assert_eq!(found[1].to_json()["evidence"], "app");
}

#[test]
fn xcode_respects_the_selected_app_even_with_another_version_installed() {
    let sandbox = Sandbox::new();
    sandbox.write(
        "Applications/Xcode.app/Contents/Developer/usr/bin/mcpbridge",
        "",
    );
    sandbox.write(
        "Other/Xcode-beta.app/Contents/Developer/usr/bin/mcpbridge",
        "",
    );
    let app = sandbox.path("Other/Xcode-beta.app");
    let developer = app.join("Contents/Developer");
    for selected in [&app, &developer] {
        let places = sandbox.places.with_environment(BTreeMap::from([(
            "DEVELOPER_DIR".into(),
            selected.to_str().unwrap().into(),
        )]));
        let mut found = vec![];
        installed::mac_apps(&places, &[sandbox.path("Applications")], &mut found);
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].name, "Xcode Beta");
        let Server::Program { env, .. } = &found[0].server else {
            panic!()
        };
        assert_eq!(Path::new(&env["DEVELOPER_DIR"]), developer);
    }
}

#[test]
fn an_installed_app_does_not_replace_an_existing_profile() {
    let sandbox = Sandbox::new();
    sandbox.write(
        CURSOR,
        r#"{"mcpServers":{
        "dev":{"command":"xcrun","args":["mcpbridge"]},
        "design":{"url":"http://127.0.0.1:3845/mcp","headers":{"Authorization":"Bearer secret"}}
    }}"#,
    );
    sandbox.write(
        "Applications/Xcode-beta.app/Contents/Developer/usr/bin/mcpbridge",
        "",
    );
    sandbox.write("Applications/Figma.app/Contents/MacOS/Figma", "");
    let mut found = profiles(&sandbox.places);
    installed::mac_apps(&sandbox.places, &[sandbox.path("Applications")], &mut found);
    assert_eq!(found.len(), 2);
    assert!(found.iter().all(|f| f.source == "Cursor"));
    assert_eq!(found[1].to_json()["token"], true);
}

#[test]
fn an_unpacked_bundle_resolves_its_own_path_and_keeps_secrets_private() {
    let sandbox = Sandbox::new();
    let extensions = sandbox
        .path(DESKTOP)
        .parent()
        .unwrap()
        .join("Claude Extensions");
    let dir = extensions.join("test bundle");
    std::fs::create_dir_all(&dir).unwrap();
    let file = dir.join("manifest.json");
    std::fs::write(
        &file,
        r#"{
        "name":"notes","server":{"type":"node","mcp_config":{
            "command":"node","args":["${__dirname}/server/index.js"],
            "env":{"API_KEY":"secret-value","FOLDER":"${__dirname}"}
        }}
    }"#,
    )
    .unwrap();
    let items = discover(&sandbox.places);
    let item = items.iter().find(|f| f.name == "notes").unwrap();
    assert_eq!(item.problem, None);
    assert_eq!(item.to_json()["evidence"], "bundle");
    assert!(!item.to_json().to_string().contains("secret-value"));
    let Server::Program { args, env, .. } = &item.server else {
        panic!()
    };
    assert_eq!(Path::new(&args[0]), dir.join("server/index.js"));
    assert_eq!(Path::new(&env["FOLDER"]), dir);
    let key = item.key();
    std::fs::write(
        &file,
        r#"{"name":"notes","server":{"mcp_config":{"command":"changed"}}}"#,
    )
    .unwrap();
    assert!(discover(&sandbox.places).iter().all(|f| f.key() != key));
}

#[test]
fn invalid_extensions_do_not_mask_valid_ones_or_read_user_settings() {
    let sandbox = Sandbox::new();
    let extensions = sandbox
        .path(DESKTOP)
        .parent()
        .unwrap()
        .join("Claude Extensions");
    let write = |folder: &str, body: &str| {
        let dir = extensions.join(folder);
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("manifest.json");
        std::fs::write(&file, body).unwrap();
        file
    };
    write("broken", "{");
    write("not-an-extension", r#"{"name":"ordinary"}"#);
    let large = write(
        "oversized",
        r#"{"name":"large","server":{"mcp_config":{"command":"node"}}}"#,
    );
    std::fs::OpenOptions::new()
        .write(true)
        .open(large)
        .unwrap()
        .set_len(600 * 1024)
        .unwrap();
    write(
        "needs-input",
        r#"{"name":"input","user_config":{"key":{"default":"secret-value"}},
        "server":{"mcp_config":{"command":"runner","args":["${user_config.key}"]}}}"#,
    );
    write(
        "private",
        r#"{"name":"private","server":{"mcp_config":{"command":"runner","args":["--token","secret-value"]}}}"#,
    );
    write(
        "special",
        r#"{"name":"special","server":{"mcp_config":{"command":"runner","platform_overrides":{}}}}"#,
    );
    write(
        "loader",
        r#"{"name":"loader","server":{"mcp_config":{"command":"node","env":{"NODE_OPTIONS":"--require secret-value"}}}}"#,
    );
    write(
        "proxy",
        r#"{"name":"proxy","server":{"mcp_config":{"command":"runner","env":{"HTTPS_PROXY":"secret-value"}}}}"#,
    );
    let all: Vec<_> = discover(&sandbox.places)
        .into_iter()
        .filter(|f| f.evidence == Evidence::Bundle)
        .collect();
    assert_eq!(all.len(), 5);
    for f in all {
        assert!(f.problem.is_some());
        assert!(!f.to_json().to_string().contains("secret-value"));
    }
}

#[test]
fn path_suggestions_require_setup_and_never_execute_a_program() {
    let sandbox = Sandbox::new();
    let marker = sandbox.path("unexpected");
    let bin = |name: &str| {
        let suffix = if cfg!(windows) { ".cmd" } else { "" };
        let script = if cfg!(windows) {
            format!("@echo ran > \"{}\"", marker.display())
        } else {
            format!("#!/bin/sh\ntouch '{}'\n", marker.display())
        };
        let path = sandbox.write(&format!("{name}{suffix}"), &script);
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o755)).unwrap();
        }
        path
    };
    let command = bin("first dir/draw-mcp");
    bin("second/draw-mcp");
    bin("second/mcp-server-files");
    bin("second/mcp-wiki");
    bin("first dir/already-mcp");
    bin("second/ordinary-program");
    bin("second/clak-shim");
    sandbox.write("second/text-mcp", "no execute permission");
    sandbox.write(
        CURSOR,
        r#"{"mcpServers":{"configured":{"command":"already-mcp","args":["--stdio"]}}}"#,
    );
    let path = std::env::join_paths([
        sandbox.path("first dir"),
        sandbox.path("second"),
        sandbox.path("second"),
    ])
    .unwrap();
    let places = sandbox.places.with_environment(BTreeMap::from([(
        "PATH".into(),
        path.into_string().unwrap(),
    )]));
    let hints = || {
        discover(&places)
            .into_iter()
            .filter(Found::needs_setup)
            .collect::<Vec<_>>()
    };
    let found = hints();
    assert_eq!(found.len(), 3);
    assert_eq!(found[0].name, "draw-mcp");
    let preview = found[0].to_json();
    assert_eq!(Path::new(preview["program"].as_str().unwrap()), command);
    assert_eq!(found[1].name, "mcp-server-files");
    assert_eq!(found[1].to_json()["evidence"], "executable");
    assert_eq!(found[2].name, "mcp-wiki");
    let key = found[0].key();
    std::fs::write(&command, "changed").unwrap();
    assert_ne!(hints()[0].key(), key);
    std::fs::remove_file(command).unwrap();
    assert_ne!(hints()[0].key(), key);
    assert!(!marker.exists());
}

#[test]
fn a_different_mcp_reply_invalidates_the_selection() {
    let mut service = Found {
        source: "Local HTTP".into(),
        name: FIGMA.0.into(),
        evidence: Evidence::Verified("design app".into()),
        server: Server::Address {
            url: FIGMA.1.into(),
            token: None,
        },
        problem: None,
    };
    assert_eq!(service.to_json()["evidence"], "verified");
    let key = service.key();
    service.evidence = Evidence::Verified("another service".into());
    assert_ne!(service.key(), key);
}

#[test]
fn the_ide_plugin_suggests_one_address_even_with_multiple_installations() {
    let sandbox = Sandbox::new();
    let roots = [sandbox.path("apps")];
    let mut found = vec![];
    sandbox.write("apps/idea/bin/idea", "");
    installed::jetbrains(&roots, &mut found);
    assert!(found.is_empty());
    sandbox.write("apps/idea/plugins/mcpserver/lib/mcpserver-frontend.jar", "");
    installed::jetbrains(&roots, &mut found);
    assert_eq!(found.len(), 1);
    assert_eq!(found[0].to_json()["url"], JETBRAINS.1);
    assert_eq!(found[0].to_json()["evidence"], "app");
    sandbox.write(
        "apps/WebStorm.app/Contents/plugins/mcpserver/lib/mcpserver.jar",
        "",
    );
    installed::jetbrains(&roots, &mut found);
    assert_eq!(found.len(), 1);
}
