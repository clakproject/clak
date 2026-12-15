# Clak on Linux

Each Linux release includes `clak`, `clak-shim` and `clak-daemon` for x64 and ARM.
The binaries are static. The daemon runs the hub without a desktop app.
By default, `clak-daemon` denies new requests for permission.

Choose one mode when you start the daemon. Use `clak status` in a second terminal
on the same machine to check access.

## Automatic approval over SSH or in a container

Use this mode only if you trust every agent and program that can reach the hub.
An agent can change the configuration and run local programs with your privileges.

```bash
clak-daemon --bypass-permissions
```

The hub approves connections, enabled commands, configuration changes and simple MCP
confirmations without a prompt. Blocks and disabled commands still apply.
Clak cannot supply form data or complete a browser sign-in for you.

The flag applies to this process only. Restart the daemon without the flag to end
automatic approval. Automatic grants expire. Configuration changes and command results remain.

## Consent in the terminal

```bash
clak-daemon --ask
```

Type `y` or `n` in the daemon's terminal to answer each request.
The daemon accepts an answer only while the question is on screen.

## Consent in a browser

```bash
clak-daemon --web
```

The page listens on `127.0.0.1:7780`. Use `--port` to change the port.
Choose a long password on first use or set it with `clak-daemon --set-password`.
Clak stores the hash in `web.password` in the hub folder. The daemon reads the hash
at startup.

To reach the page from another computer, open an SSH tunnel.

```bash
ssh -L 7780:127.0.0.1:7780 server
```

You can also use `tailscale serve 7780`. In that case, pass
`--url https://<server>.<tailnet>.ts.net` to `clak-daemon --web` so the links use that address.

The agent receives a link to each permission request. Open the link, answer the question
and let the agent retry. You can also review or revoke permissions on the page.

Agents under your account can reach the page and read the password hash.
Keep the password private. For isolation, use a separate user account or a container.
An agent under your account can change files or restart the hub.

## Agent setup and storage

Add `clak` to the PATH on the host. For an MCP client, register `clak-shim` as a stdio
server. For example, use `claude mcp add clak -- clak-shim` in Claude Code.
Linux has no desktop app to install the skill or configure clients for you.

Clak identifies the agent from its parent processes in `/proc`, up to the session
boundary (sshd, tmux, screen or the user's systemd). It checks the executable content
and normally asks again after a change.

The hub stores connector tokens in `connectors.secrets` and API secrets in `apis.secrets`.
These files contain unencrypted secrets. File permissions restrict access to the user (0600).

See the [README](../README.md) for the rest of Clak.
