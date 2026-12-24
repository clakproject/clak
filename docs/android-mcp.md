# MCP between Android apps

**Version 1.**

How an app on a phone offers an MCP server to the other apps on it, without a port, without
the internet, and without knowing who will use it. Clak is one client; nothing here is about
Clak. MCP has no transport of this kind, and the names below are ours.

`android/mcp` is a library that does the server's part, and `android/sample` uses it. `android/client` is
an example of the client's part. How to use them, step by step:
[Connecting an Android app](android-apps.md).

## The server

1. A **service**, exported, with the action `mcp.android.SERVER`. Its label is the server's name.
   Clients find it with `PackageManager.queryIntentServices`; since Android 11 a client sees it only
   if its manifest has both actions, this and the next, in `<queries>`.
2. An **activity**, exported, with the action `mcp.android.AUTHORIZE` and the default category.
   A client starts it with `startActivityForResult`, in the server's package. It reads who is asking from `getCallingActivity()`, asks the
   user, and answers `RESULT_OK` for a yes. The yes is kept for that package signed with that
   certificate, and the app lets the user take it back. If the user has already said yes, it answers
   at once.

## A connection

1. The client binds to the service, with `BIND_AUTO_CREATE`. While it is bound Android keeps
   the server awake, even if the user never opened it.
2. The service returns the binder of a `Messenger`. The client sends a `Message` with `what = 1`,
   one end of a socket pair in its data as `stream` (a `ParcelFileDescriptor`), and `replyTo`.
3. The server reads who is calling from `Message.sendingUid`, and answers:
   `what = 2`, connected; `what = 3`, not allowed, and it closes the stream.
4. On the stream they speak MCP as over stdio: JSON-RPC messages, one per line, in UTF-8.
   The client begins, with `initialize`. The server says in it which version of MCP it speaks: that is
   MCP's own, and has nothing to do with the version of this page.
5. Either one ends it by closing the stream. The client then unbinds.

What a client has to take care of:

- **An app may not answer**: it can be broken, or slow to start. Give it a limit; Clak's is 20 seconds.
- **After a crash Android starts the app again**, and calls `onServiceConnected` once more. The old stream
  is gone: unbind, and open another connection.
- **Close your copy of the server's end** once it is sent, or the stream doesn't end when the server goes.
- **`what = 3`** can come also after a yes: the user took it back. Ask again only if the user wants to.

## Who trusts whom

| | Checked by | How |
| --- | --- | --- |
| The client | The server | The user's yes, for the package and its certificate, read from the system |
| The server | The client | The certificate it had when the user chose it; if it changes, no connection |
| The commands | The client | Clak asks for each app and each command, as for any program |

Two apps that share a user id can't be told apart, and are refused.

## Versions

There is no version to exchange: what is written here is version 1, and an app that follows it works with
any other that does. A server ignores a message with another `what`; a client takes any answer but `2` as a no;
both ignore a key they don't know in a message's data. So a later version can add things. One that breaks what
is here takes new names for the two actions, such as `mcp.android.SERVER_2`, and an app can offer both.

## Why not a port

A server on `127.0.0.1` works too, and Clak can add one by its address. But any app can reach a
port, nobody can tell which app is behind it, and Android freezes an app in the background that
nobody is bound to.
