//! Only inspect known folders and executable names. Do not run shell commands or candidate programs.

use super::{Evidence, Found, Server, server};
use clak_connectors::connector::{loads_code, redirects};
use clak_connectors::launch::{self, Launch};
use clak_setup::{Places, clients};
use serde_json::Value;
use std::collections::{BTreeMap, HashSet};
use std::path::{Path, PathBuf};

pub(super) fn collect(places: &Places, found: &mut Vec<Found>) {
    for profile in clients::desktop_files(places) {
        if let Some(parent) = profile.parent() {
            bundles(&parent.join("Claude Extensions"), found);
        }
    }

    #[cfg(target_os = "macos")]
    let roots = ["/Applications".into(), places.home.join("Applications")];
    #[cfg(target_os = "macos")]
    mac_apps(places, &roots, found);

    #[cfg(windows)]
    let roots = {
        if places.local_app_data.join("Figma/Figma.exe").is_file() {
            figma(found);
        }
        let mut roots = vec![
            places.local_app_data.join("Programs"),
            places.local_app_data.join("JetBrains/Toolbox/apps"),
        ];
        if let Some(folder) = places
            .var("ProgramFiles")
            .map(Path::new)
            .filter(|p| p.is_absolute())
        {
            roots.push(folder.join("JetBrains"));
        }
        roots
    };

    #[cfg(not(any(windows, target_os = "macos")))]
    let roots = [
        places.home.join(".local/share/JetBrains/Toolbox/apps"),
        "/opt".into(),
    ];
    jetbrains(&roots, found);

    if let Some(path) = places.var("PATH") {
        programs(path, found);
    }
}

#[cfg(any(test, target_os = "macos"))]
pub(super) fn mac_apps(places: &Places, roots: &[PathBuf], found: &mut Vec<Found>) {
    let selected = places
        .var("DEVELOPER_DIR")
        .map(PathBuf::from)
        .filter(|dir| dir.is_absolute())
        .map(|dir| {
            if dir.extension().is_some_and(|ext| ext == "app") {
                dir.join("Contents/Developer")
            } else {
                dir
            }
        });
    let xcode = selected
        .into_iter()
        .chain(roots.iter().flat_map(|root| {
            ["Xcode.app", "Xcode-beta.app"].map(|app| root.join(app).join("Contents/Developer"))
        }))
        .find(|dir| dir.join("usr/bin/mcpbridge").is_file());
    if let Some(dir) = xcode
        && let Some(developer) = dir.to_str()
        && !found.iter().any(|f| {
            matches!(&f.server, Server::Program { program, args, .. }
            if (program == "xcrun" || program == "/usr/bin/xcrun") && args == &["mcpbridge"])
        })
    {
        found.push(Found {
            source: "Installed apps".into(),
            name: if dir.ends_with("Xcode-beta.app/Contents/Developer") {
                "Xcode Beta"
            } else {
                "Xcode"
            }
            .into(),
            server: Server::Program {
                program: "/usr/bin/xcrun".into(),
                args: vec!["mcpbridge".into()],
                env: BTreeMap::from([("DEVELOPER_DIR".into(), developer.into())]),
            },
            evidence: Evidence::Application(
                "Open Xcode and allow external agents to use Xcode Tools.",
            ),
            problem: None,
        });
    }

    if roots
        .iter()
        .any(|root| root.join("Figma.app/Contents/MacOS/Figma").is_file())
    {
        figma(found);
    }
}

#[cfg(any(test, windows, target_os = "macos"))]
fn figma(found: &mut Vec<Found>) {
    installed_http(
        found,
        super::FIGMA,
        "Enable the desktop MCP server in Figma Dev Mode, then check local HTTP.",
    );
}

/// An IDE can include the plugin even when its MCP server is off.
pub(super) fn jetbrains(roots: &[PathBuf], found: &mut Vec<Found>) {
    for root in roots {
        let Ok(dirs) = std::fs::read_dir(root) else {
            continue;
        };
        for dir in dirs.take(256).flatten() {
            if !dir.file_type().is_ok_and(|kind| kind.is_dir()) {
                continue;
            }
            let mut app = dir.path();
            if app.extension().is_some_and(|ext| ext == "app") {
                app.push("Contents");
            }
            let lib = app.join("plugins/mcpserver/lib");
            if lib.join("mcpserver.jar").is_file() || lib.join("mcpserver-frontend.jar").is_file() {
                installed_http(
                    found,
                    super::JETBRAINS,
                    "Enable the MCP server in the IDE. If the port differs, use Add → MCP server….",
                );
                return;
            }
        }
    }
}

fn installed_http(found: &mut Vec<Found>, (name, url): (&str, &str), hint: &'static str) {
    if found.iter().any(|f| {
        matches!(&f.server, Server::Address { url: address, .. }
        if clak_connectors::same_url(address, url))
    }) {
        return;
    }
    found.push(Found {
        source: "Installed apps".into(),
        name: name.into(),
        server: Server::Address {
            url: url.into(),
            token: None,
        },
        evidence: Evidence::Application(hint),
        problem: None,
    });
}

/// Read the unpacked MCPB manifest. Leave extension preferences and user values alone.
fn bundles(root: &Path, found: &mut Vec<Found>) {
    let Ok(dirs) = std::fs::read_dir(root) else {
        return;
    };
    let mut bundles: Vec<_> = dirs
        .take(128)
        .flatten()
        .filter(|dir| dir.file_type().is_ok_and(|kind| kind.is_dir()))
        .map(|dir| dir.path())
        .collect();
    bundles.sort();
    for dir in bundles {
        let path = dir.join("manifest.json");
        if !path
            .symlink_metadata()
            .is_ok_and(|m| m.is_file() && m.len() <= 512 * 1024)
        {
            continue;
        }
        let Ok(bytes) = std::fs::read(&path) else {
            continue;
        };
        let Ok(manifest) = serde_json::from_slice::<Value>(&bytes) else {
            continue;
        };
        let Some(name) = manifest.get("name").and_then(Value::as_str) else {
            continue;
        };
        let Some(config) = manifest
            .pointer("/server/mcp_config")
            .and_then(Value::as_object)
        else {
            continue;
        };
        let mut config = config.clone();
        let Some(folder) = dir.to_str() else { continue };
        for (field, value) in &mut config {
            match (field.as_str(), value) {
                ("command", value) => expand(value, folder),
                ("args", Value::Array(args)) => {
                    for arg in args {
                        expand(arg, folder);
                    }
                }
                ("env", Value::Object(env)) => {
                    for value in env.values_mut() {
                        expand(value, folder);
                    }
                }
                _ => {}
            }
        }
        let Some(mut item) = server("Claude Desktop extensions", name, &config, Evidence::Bundle)
        else {
            continue;
        };
        if let Server::Program { env, .. } = &item.server
            && env.keys().any(|key| loads_code(key) || redirects(key))
        {
            item.problem = Some("Review the variables that affect code or network access.".into());
        } else if config.contains_key("platform_overrides")
            || manifest
                .get("user_config")
                .and_then(Value::as_object)
                .is_some_and(|c| !c.is_empty())
        {
            item.problem = Some("This extension needs its own settings.".into());
        }
        found.push(item);
    }
}

fn expand(value: &mut Value, folder: &str) {
    if let Value::String(s) = value {
        *s = s.replace("${__dirname}", folder);
    }
}

/// Preserve PATH order and show the full path in the editor.
fn programs(path: &str, found: &mut Vec<Found>) {
    let mut seen = HashSet::new();
    let mut directories = HashSet::new();
    for dir in std::env::split_paths(path).take(64) {
        if !dir.is_absolute()
            || dir.to_string_lossy().starts_with(r"\\")
            || !directories.insert(dir.clone())
        {
            continue;
        }
        let Ok(entries) = std::fs::read_dir(&dir) else {
            continue;
        };
        let mut candidates = Vec::new();
        for entry in entries.take(4096).flatten() {
            let Some(file) = entry.file_name().to_str().map(str::to_owned) else {
                continue;
            };
            let lower = file.to_ascii_lowercase();
            #[cfg(windows)]
            let Some((lower, "exe" | "cmd" | "bat")) = lower.rsplit_once('.') else {
                continue;
            };
            if !(lower.ends_with("-mcp")
                || lower.ends_with("-mcp-server")
                || lower.starts_with("mcp-"))
            {
                continue;
            }
            let Some(program) = entry.path().to_str().map(str::to_owned) else {
                continue;
            };
            if !program.chars().any(char::is_control)
                && !super::secret_arg(&program)
                && launch::resolve(&program, path.as_ref()).is_some()
            {
                candidates.push((file, program));
            }
        }
        candidates.sort();
        for (file, program) in candidates {
            let name = Launch {
                program: file.clone(),
                args: vec![],
            }
            .short_name();
            if !seen.insert(name.to_ascii_lowercase())
                || found.iter().any(|f| {
                    matches!(&f.server, Server::Program { program: existing, .. }
                    if existing == &program || existing == &file || existing == &name)
                })
            {
                continue;
            }
            let Ok(file) = std::fs::metadata(&program) else {
                continue;
            };
            found.push(Found {
                source: "Programs on PATH".into(),
                name,
                server: Server::Program {
                    program,
                    args: vec![],
                    env: BTreeMap::new(),
                },
                evidence: Evidence::Executable {
                    size: file.len(),
                    modified: file.modified().ok(),
                },
                problem: None,
            });
            if seen.len() >= 64 {
                return;
            }
        }
    }
}
