# Developing Clak

How Clak is built, tried, packaged and released. What it does and how to install it are in
the [README](../README.md).

## The pieces

```text
crates/
  clak-wire        strict JSON, locations (home, lockfile, pipe/socket), IPC channel
  clak-platform    the real system: who the agent is, signatures, loopback ports, secrets
  clak-hub         the core: programs, agents, permissions, questions, the two channels
  clak-connectors  MCP servers: over HTTP, with a token or OAuth, or local programs over stdio
  clak-apis        REST APIs, from OpenAPI or by hand
  clak-settings    the settings as a program: `clak settings …`
  clak-host        everything together, with the real system
  clak-agent       `clak` (command line) and `clak-shim` (MCP over stdio)
  clak-setup       the skill, PATH, start with the system, clak://, MCP clients
  clak-discovery   MCP candidates from client profiles, apps, extensions and local HTTP
  clak-backup      backups locked with the user's password, and their restore after a check
  clak-kit         the program side, for writing programs in Rust
  clak-daemon      the hub on its own, without an interface
  clak-remote      remote access: MCP over HTTP, the sign-in, the tunnels (docs/android.md)
  clak-android     the hub as a library for the Android app, a prototype (docs/android.md)
  clak-app         the Tauri app: tray, notifications, consent, panel
android/           the Android app, a prototype, in Kotlin; `android/mcp` is a library for any app
ui/                the pages of the app and of `clak-daemon`: Svelte 5 and TypeScript, built with
                   Vite into `ui/dist` and `ui/dist-daemon`, which the two embed; colors and
                   sizes in `clak.css` (docs/design-system.md)
docs/              the extension guide, the protocol, Linux, this page; the README's screenshots
examples/          the same minimal extension in Python, JavaScript and C#
scripts/           packaging, release notes and the version; the git hook
```

`clak_discovery::discover` reads local files without Tauri or a live hub.
`clak-setup` supplies the client profiles. The panel calls
`clak_discovery::check_local_http` when you select **Check local HTTP**.
`clak-connectors` handles the MCP requests at the default addresses.
The panel receives a preview without token or variable values. The app checks each
selection again before it imports a server.

The hub, the app and the command line share only `daemon.json` (in `~/.clak`, or
`CLAK_HOME`), the control channel, the programs' WebSocket and the hub's files (`apps.json`,
`commands.json`, `connectors.json`, `apis.json` and their `.secrets`). Only the
app writes `backup.json`, the settings of the automatic backup.

## Building

Use Node 22 (22.18 or newer) or Node 24 or later. The app and `clak-daemon` embed their pages,
so build these first and again after each change in `ui/`.

```bash
cd ui
npm ci
npm run build
```

Without them the build of the two crates stops and says so (`ui/built.rs`). The Rust version is
fixed in `rust-toolchain.toml`.

```bash
cargo build
```

```bash
cargo test
```

The app isn't among the default members, because it pulls in Tauri:

```bash
cargo build -p clak-app
```

Clippy on the whole workspace and the git hook compile the app too.

### The pages

Each window is a page, at the address the app opens (`ui/command.html`), with its component in a
folder of its own (`ui/src/command/`). What the windows share is in `ui/src/lib/`:

| Module | What it has |
|---|---|
| `backend.ts` | The only door to the app: its commands and events, with their types |
| `hub-data.ts`, `app-data.ts` | The types of the data, written from the Rust that sends it |
| `hub.svelte.ts` | The hub's state, log and replies, kept up to date |
| `describe.ts`, `names.ts`, `effects.ts` | The sentences, the initials, what a command's effect says |
| `icons.ts`, `app-icons.svelte.ts` | The drawn icons, and the programs' real ones |
| `motion.ts`, `scrollbars.ts`, `clipboard.ts` | What works on the page's elements directly |
| `choice.ts` | `{@attach choice(…)}`, on every button that decides something: a click counts only for what was on screen when its press began |
| `window.ts` | What every window does at its start |
| `components/` | The parts that more than one place draws |
| `question/` | A question and its answer, for the app's window and the page of `clak-daemon` |

To add a window:

1. Write `ui/<name>.html` like `ui/command.html`: its style sheets, `clak.css` first, and its
   module. The build finds it by itself.
2. Write `ui/src/<name>/main.ts`, which asks for the data and calls `openWindow`, and the
   component next to it.

What the three dialogs for servers and APIs share is in `ui/src/dialog/`.

The page of `clak-daemon` (`--web`) isn't a window: its HTML and style are in `ui/daemon/`, its
components in `ui/src/daemon/`, and `vite.daemon.config.ts` builds it into `ui/dist-daemon`, with the
fixed addresses that the server knows.

**A question** is written once, in `ui/src/lib/question/Question.svelte`: the delay before the buttons
work, the one answer, the expiry, the form. The window (`ui/src/consent/`) and the page's card
(`ui/src/daemon/QuestionCard.svelte`) lay out its parts and send the answer. Whether a form's answer fits
is only the hub's to say: `Form::check` (`crates/clak-hub/src/elicitation.rs`) lists every field that is
wrong, and the question shows each error at its field. A new rule goes there, never in the pages.

The app's policy refuses a `style` attribute: use a class, or the `style:` directive for a value
known only at run time. The pages run in the system's WebView, on the oldest supported Mac the one
of Safari 16: the build translates newer syntax, not newer functions such as `URL.canParse`.

```bash
npm run check
```

```bash
npm test
```

The first checks the types, the second runs the tests next to the modules (`*.test.ts`).

### Pull request checks

The [Checks workflow](../.github/workflows/checks.yml) compares the proposed merge with its
first parent. The `needed` job reports the scope in the run summary.
Pull requests into `main` use the checks below. Other branches run all checks unless only
documentation changes.

| Changes | Checks |
|---|---|
| Documentation only | No build or tests |
| Changes to the app's windows in `ui/` | The build of the pages, their types and tests, JavaScript syntax, version and updater manifest |
| Edits to release scripts, with or without UI changes | The same checks plus dependency notices for all four release targets |
| Other changes | All checks, with Rust tests on Windows, macOS and Linux |

Some edits in `ui/` and `scripts/` need all checks. The daemon embeds its page: what it is made of
(`ui/daemon`, `ui/src/daemon`, `ui/src/lib`, `clak.css`, `form.css`), its build and the npm packages count
as Rust code. The Windows and macOS jobs exercise `scripts/install-tauri.mjs` on each system. Every
job that compiles the app or the daemon builds the pages first. A move out of the source tree also
counts as a deletion.

The full run checks the Rust format and treats Clippy warnings as errors.
Linux excludes `clak-app`. The macOS tests measure line coverage against `COVERAGE_FLOOR`.
The `CI` job verifies that every selected job passed.

Only `main` saves Rust caches. The [Caches workflow](../.github/workflows/caches.yml)
refreshes the test caches on Mondays and Thursdays and when build inputs change.
It builds dependencies only when the exact key is absent. Each release target has a separate cache.

You can run the Rust checks locally.

```bash
cargo fmt --all --check
```

```bash
cargo clippy --workspace --all-targets --locked -- -D warnings
```

```bash
cargo llvm-cov --workspace --locked --summary-only
```

A git hook runs formatting and clippy before every commit that touches Rust:

```bash
git config core.hooksPath scripts/hooks
```

## Trying it

With a home of its own, so as not to touch the real one:

```bash
CLAK_HOME=/tmp/clak-try cargo run -p clak-app -- --show
```

A test program, a notepad that agents read and extend:

```bash
CLAK_HOME=/tmp/clak-try cargo run -p clak-kit --example notes
```

```bash
CLAK_HOME=/tmp/clak-try cargo run -p clak-agent --bin clak -- notes append --line "milk"
```

## The app

```text
ClakApp                       in the tray, with the hub (or watching the one already running)
ClakApp --show                and the panel open
ClakApp --no-broker           only watch, without starting a hub
ClakApp --quit [--update]     closes the running copy (and reopens it after the update)
ClakApp --setup | --uninstall from the installer
ClakApp clak://…              a link, to the running copy
```

If a hub is already running (another copy, the daemon), the app watches it from the control
channel, read-only for connectors and APIs, and takes its place as soon as it goes away.

## Installer and release

```bash
node scripts/bundle.mjs
```

It builds the pages, the command line and the app, and writes the notices of the Rust crates and
of the npm packages that ship.

On Windows a per-user NSIS installer, without administrator rights, that calls
`ClakApp --setup` after copying and `ClakApp --uninstall` before removal; on the Mac `.app` and
`.dmg`. `clak` and `clak-shim` go next to the app.

The [Release workflow](../.github/workflows/release.yml) starts on a push to `main`.
It ignores changes limited to Markdown, `docs/`, `examples/`, `scripts/hooks/`, `.github/`
or `.gitignore`. A manual run remains available.

Release reuses a successful `CI` job only when the pull request head and the release commit
have the same Git tree. Otherwise, all checks run alongside the builds. Nothing is published
without successful checks.

Windows, the Mac, Linux and, with its key, the [Android app](android.md#building-the-prototype) are
published separately, each as soon as it is built: the first one publishes the release, the others
are added to it. If a build fails, the others still go out, and **Re-run failed jobs** adds the
missing one to the same release. An installed app offers a release only when it has the file for
its system.

Clak ships installers for Windows x64 and Macs with Apple silicon, and Linux archives for
x64 and ARM64. Release notes start with **Unreleased** from `CHANGELOG.md`.
The version uses `X.Y` from `[workspace.package]` in `Cargo.toml` plus the run number.
Run `node scripts/version.mjs 0.4.0` to move to a new `X.Y`.

The Mac app is signed with a Developer ID and notarized. The installed apps update themselves
through Tauri's updater, which installs only files signed with Clak's key: its public half is
in `crates/clak-app/tauri.conf.json`, the private one in the `release` environment's secrets
(`TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`) or, for a local build, in
`.secrets/updater.key` and `.secrets/updater.password`. Without it the installers have no
updater files.

## The README's screenshots

The pictures in `docs/images` are the app's real pages (`ui/`, built by the script) with example data, never a
real hub's: `docs/screenshots/demo.js` stands in for the app's backend, and Chrome without a
window photographs them in the light and the dark appearance.

```bash
node docs/screenshots/shoot.mjs
```

The terminal beside the panel in the first picture shows what `clak` prints for the same
data (`crates/clak-agent/src/render.rs`): it is written in `docs/screenshots/frame.html`, to
update by hand when that output changes.

Run it again when the pages change. It needs Google Chrome (`CHROME` for another path),
Node 22 (22.18 or newer) or Node 24 or later, and the packages of `ui/` (`npm ci`). On the Mac the
example programs' real icons are used when they are installed.
