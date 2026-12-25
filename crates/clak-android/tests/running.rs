//! What the Android app does, on the computer that runs the tests: the user adds an app, Clak's
//! screen runs its command as an agent would, and the user is asked at each step.

use clak_android::{Running, Screen, origin};
use clak_wire::location;
use futures_util::{SinkExt, StreamExt};
use serde_json::{Map, Value, json};
use std::path::PathBuf;
use std::sync::mpsc;
use tokio_tungstenite::tungstenite::Message;

const KEY: clak_android::Key = [7; 32];

fn folder(name: &str) -> PathBuf {
    std::env::temp_dir().join(format!("clak-android-{name}-{}", std::process::id()))
}

#[test]
fn starts_once_and_leaves_nothing_behind() {
    let home = folder("start");
    let hub = Running::start(&home, Screen::default(), &KEY).unwrap();
    assert_ne!(hub.port(), 0);
    assert!(location::lockfile(&home).exists());
    assert!(Running::start(&home, Screen::default(), &KEY).is_err());

    hub.stop();
    assert!(!location::lockfile(&home).exists());
    Running::start(&home, Screen::default(), &KEY)
        .unwrap()
        .stop();
    std::fs::remove_dir_all(&home).unwrap();
}

/// An app with an extension, and one command, `greet`, which answers with the name it is given.
async fn app(stream: tokio::io::DuplexStream) {
    let (mut socket, _) = tokio_tungstenite::client_async("ws://clak/", stream)
        .await
        .unwrap();
    let register = json!({
        "type": "register",
        "protocol": 1,
        "resource": { "app": "Notes", "title": "Notes", "instance_id": "1" },
        "tools": [{ "name": "greet", "description": "Says hello.", "input_schema": { "type": "object" } }],
    });
    socket
        .send(Message::text(register.to_string()))
        .await
        .unwrap();
    while let Some(Ok(message)) = socket.next().await {
        let Message::Text(text) = message else {
            continue;
        };
        let message: Value = serde_json::from_str(&text).unwrap();
        if message["type"] == "call" {
            let answer = json!({
                "type": "result",
                "call_id": message["call_id"],
                "content": format!("hello {}", message["arguments"]["name"].as_str().unwrap()),
            });
            socket
                .send(Message::text(answer.to_string()))
                .await
                .unwrap();
        }
    }
}

fn ask(hub: &Running, request: Value) -> mpsc::Receiver<Value> {
    let (sender, receiver) = mpsc::channel();
    let request: Map<String, Value> = request.as_object().unwrap().clone();
    hub.request(request, move |answer| {
        let _ = sender.send(answer);
    });
    receiver
}

/// The next news that has `kind` in it, past the others.
fn next(screen: &Screen, kind: &str) -> Value {
    loop {
        let news = screen.next().unwrap();
        if !news[kind].is_null() {
            return news;
        }
    }
}

/// The next question, checked and answered.
fn answer(screen: &Screen, kind: &str, answer: &str) -> Value {
    let news = next(screen, "ask");
    let question = news["ask"].clone();
    assert_eq!(question["kind"], kind, "{news}");
    assert!(screen.answer(question["id"].as_str().unwrap(), answer, false));
    question
}

#[test]
fn an_app_with_an_extension_connects_by_itself() {
    let home = folder("call");
    let screen = Screen::default();
    let hub = Running::start(&home, screen.clone(), &KEY).unwrap();
    let apps = tokio::runtime::Runtime::new().unwrap();
    let connect = |certificate: &str| {
        let (ours, theirs) = tokio::io::duplex(64 * 1024);
        hub.connect(ours, origin("com.example.notes", certificate));
        apps.spawn(app(theirs))
    };

    let first = connect("AA");
    let question = answer(&screen, "app", "once");
    assert_eq!(question["who"][0]["label"], "Package");
    assert_eq!(question["who"][0]["value"], "com.example.notes");
    assert_eq!(question["warning"], Value::Null);
    // After the yes, the hub takes a moment.
    while next(&screen, "panel")["panel"]["resources"]
        .as_array()
        .is_none_or(Vec::is_empty)
    {}

    let listed = ask(&hub, json!({ "op": "list" }));
    answer(&screen, "session", "once");
    let listed = listed.recv().unwrap();
    assert_eq!(listed["resources"][0]["name"], "notes", "{listed}");

    let call = json!({ "op": "call", "resource": "notes", "tool": "greet", "arguments": { "name": "Ada" } });
    let refused = ask(&hub, call.clone());
    answer(&screen, "use", "deny");
    assert_eq!(refused.recv().unwrap()["code"], "denied");

    // The same app comes back without a question; one with its name and another
    // certificate doesn't.
    first.abort();
    drop(connect("AA"));
    drop(connect("BB"));
    answer(&screen, "app", "deny");

    hub.stop();
    screen.close();
    while screen.next().is_some() {}
    std::fs::remove_dir_all(&home).unwrap();
}

/// The next state of remote access that is as `wanted`.
fn remote(screen: &Screen, wanted: impl Fn(&Value) -> bool) -> Value {
    loop {
        let state = next(screen, "panel")["panel"].clone();
        if state["type"] == "remote" && wanted(&state) {
            return state;
        }
    }
}

#[test]
fn remote_access_is_the_users_to_open_and_close() {
    let home = folder("remote");
    let screen = Screen::default();
    let hub = Running::start(&home, screen.clone(), &KEY).unwrap();
    let say = |message: Value| hub.remote(message.as_object().unwrap());
    let off = remote(&screen, |_| true);
    assert!(off["on"].is_null() && off["error"].is_null(), "{off}");

    // What the user wrote can't work: it says so, and stays off.
    say(json!({ "do": "on", "tunnel": "own", "address": "http://example.com", "port": "8787" }));
    let wrong = remote(&screen, |s| s["error"].is_string());
    assert!(
        wrong["error"].as_str().unwrap().contains("https"),
        "{wrong}"
    );

    let port = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let local = port.local_addr().unwrap().port().to_string();
    drop(port);
    say(
        json!({ "do": "on", "tunnel": "own", "address": "https://clak.example.com/", "port": local }),
    );
    let on = remote(&screen, |s| s["on"] == true);
    assert_eq!(on["address"], "https://clak.example.com/mcp");
    let address = format!("http://127.0.0.1:{local}/mcp");
    assert!(
        on["pairing_until"].is_null(),
        "nobody can sign in yet: {on}"
    );
    let web = tokio::runtime::Runtime::new().unwrap();
    let status = || {
        let post = reqwest::Client::new().post(&address).body("{}");
        web.block_on(async { post.send().await.map(|r| r.status().as_u16()) })
    };
    assert_eq!(status().unwrap(), 401);

    say(json!({ "do": "pair" }));
    remote(&screen, |s| s["pairing_until"].is_number());

    say(json!({ "do": "off" }));
    remote(&screen, |s| s["on"].is_null());
    let closed = std::time::Instant::now();
    while status().is_ok() {
        assert!(closed.elapsed().as_secs() < 5, "it still answers");
    }
    hub.stop();
    std::fs::remove_dir_all(&home).unwrap();
}

/// A server in another app, as `android/mcp` is: a line, a message.
async fn mcp(stream: tokio::io::DuplexStream) {
    use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
    let (reader, mut writer) = tokio::io::split(stream);
    let mut lines = BufReader::new(reader).lines();
    while let Ok(Some(line)) = lines.next_line().await {
        let message: Value = serde_json::from_str(&line).unwrap();
        let result = match message["method"].as_str().unwrap() {
            "initialize" => json!({ "protocolVersion": "2025-06-18", "capabilities": {},
                "serverInfo": { "name": "Notes", "version": "1" } }),
            "tools/list" => json!({ "tools": [{ "name": "read", "description": "Reads.",
                "inputSchema": { "type": "object" } }] }),
            "tools/call" if message["params"]["arguments"]["crash"] == true => return,
            "tools/call" => json!({ "content": [{ "type": "text", "text": "milk" }] }),
            _ => continue,
        };
        let answer = json!({ "jsonrpc": "2.0", "id": message["id"], "result": result });
        writer
            .write_all(format!("{answer}\n").as_bytes())
            .await
            .unwrap();
    }
}

#[test]
fn an_app_that_only_speaks_mcp_is_added_from_clak() {
    let home = folder("mcp");
    let screen = Screen::default();
    let hub = Running::start(&home, screen.clone(), &KEY).unwrap();
    let say = |message: Value| {
        let (sender, receiver) = mpsc::channel();
        let message = message.as_object().unwrap().clone();
        hub.servers(message, move |answer| sender.send(answer).unwrap());
        receiver.recv().unwrap()
    };
    let address = "app:com.example.notes/.Mcp#aa";
    let add = json!({ "do": "add_app", "name": "Notes", "address": address });
    assert_eq!(say(add.clone())["ok"], true);
    assert!(say(add)["error"].as_str().unwrap().contains("already"));

    // The app isn't ready, then it is: Kotlin is asked again.
    let door = next(&screen, "open")["open"].clone();
    assert_eq!(door["address"], address);
    let not_now = Err::<tokio::io::DuplexStream, _>("not now".into());
    hub.opened(door["id"].as_str().unwrap(), not_now);
    assert_eq!(next(&screen, "close")["close"], door["id"]);
    let server = |wanted: &str| loop {
        let state = next(&screen, "panel")["panel"].clone();
        let server = state["connectors"][0].clone();
        if state["type"] == "state" && server["state"] == wanted {
            break server;
        }
    };
    let waiting = server("unreachable");
    assert_eq!(waiting["error"], "not now");
    let id = waiting["id"].as_str().unwrap().to_owned();
    say(json!({ "do": "retry", "id": id }));
    let door = next(&screen, "open")["open"].clone();
    let (ours, theirs) = tokio::io::duplex(64 * 1024);
    let apps = tokio::runtime::Runtime::new().unwrap();
    apps.spawn(mcp(theirs));
    hub.opened(door["id"].as_str().unwrap(), Ok(ours));
    let active = server("active");
    assert_eq!(
        (active["transport"].as_str(), active["tools"].as_i64()),
        (Some("app"), Some(1))
    );

    // To agents it is a program like the others, with its questions.
    let listed = ask(&hub, json!({ "op": "list" }));
    answer(&screen, "session", "once");
    listed.recv().unwrap();
    let ran = ask(
        &hub,
        json!({ "op": "call", "resource": "notes", "tool": "read", "arguments": {} }),
    );
    let question = answer(&screen, "use", "once");
    assert_eq!(
        question["what"][1]["value"],
        "MCP server, app com.example.notes"
    );
    answer(&screen, "call", "once");
    assert_eq!(ran.recv().unwrap()["content"][0]["text"], "milk");

    // On the panel the user runs exactly the command shown, without a question.
    let program = active["resource_id"].as_str().unwrap();
    let list = json!({ "type": "commands", "key": format!("mcp:{id}") });
    hub.panel(list.as_object().unwrap());
    let shown = loop {
        let reply = next(&screen, "panel")["panel"].clone();
        if reply["type"] == "commands" {
            break reply["commands"][0].clone();
        }
    };
    assert_eq!(shown["name"], "read");
    let digest = shown["digest"].as_str().unwrap();
    let run = |digest: &str, arguments: Value| {
        let (sender, receiver) = mpsc::channel();
        let arguments = arguments.as_object().unwrap().clone();
        hub.run(program, "read", digest, arguments, move |answer| {
            sender.send(answer).unwrap()
        });
        receiver.recv().unwrap()
    };
    let refused = run("another version", json!({}));
    assert_eq!(refused["ok"], false);
    assert!(refused["error"].as_str().unwrap().contains("changed"));
    assert_eq!(run(digest, json!({}))["content"][0]["text"], "milk");

    // It dies halfway: the command may have done something.
    let died = run(digest, json!({ "crash": true }))["content"].to_string();
    assert!(
        died.contains("Check the result before you repeat"),
        "{died}"
    );
    assert_eq!(next(&screen, "close")["close"], door["id"]);
    server("unreachable");
    let away = run(digest, json!({}))["content"].to_string();
    assert!(away.contains("This command did not run"), "{away}");
    say(json!({ "do": "retry", "id": id }));
    let door = next(&screen, "open")["open"].clone();
    let (ours, theirs) = tokio::io::duplex(64 * 1024);
    apps.spawn(mcp(theirs));
    hub.opened(door["id"].as_str().unwrap(), Ok(ours));
    server("active");

    // Turned off, the app is let go.
    assert_eq!(
        say(json!({ "do": "enable", "id": id, "on": false }))["ok"],
        true
    );
    assert_eq!(next(&screen, "close")["close"], door["id"]);
    assert_eq!(say(json!({ "do": "remove", "id": id }))["ok"], true);
    hub.stop();
    std::fs::remove_dir_all(&home).unwrap();
}

#[test]
fn who_waits_when_the_hub_stops_is_told() {
    let home = folder("told");
    let hub = Running::start(&home, Screen::default(), &KEY).unwrap();
    // A server that never answers.
    let silent = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("http://{}/mcp", silent.local_addr().unwrap());
    let (sender, receiver) = mpsc::channel();
    let add = json!({ "do": "add", "name": "Silent", "url": url });
    hub.servers(add.as_object().unwrap().clone(), move |answer| {
        sender.send(answer).unwrap()
    });
    silent.accept().unwrap();
    hub.stop();
    let answer = receiver
        .recv_timeout(std::time::Duration::from_secs(5))
        .unwrap();
    assert_eq!(answer["ok"], false, "{answer}");
    std::fs::remove_dir_all(&home).unwrap();
}
