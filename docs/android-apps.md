# Connecting an Android app

An app can offer its commands to AI agents through Clak on the phone. There are two ways, as on a
computer, and each has a small Kotlin library and an example to start from.

| | Offer MCP | Connect to Clak |
| --- | --- | --- |
| Who begins | The user, who adds the app in Clak | The app, with a *Connect to Clak* button |
| What the app knows of Clak | Nothing: any MCP client on the phone can use it | Its protocol, through the library |
| Agents find it | Always, once added: Android starts the app when Clak needs it | While it is running and connected |
| A name for what is open | No | Yes: the title of the document |
| Library | [`android/mcp`](../android/mcp) | [`android/kit`](../android/kit) |
| Example | [`android/sample`](../android/sample) | [`android/notes`](../android/notes) |

**Offer MCP, unless you have a reason not to.** Connect to Clak when what agents work on is what the
user has open now, and it should be up to them, each time, to share it.

The other way round, an app that wants to use the commands of the others is a client:
[Use the commands of other apps](#use-the-commands-of-other-apps).

Both libraries need Android 10 or later and have no dependencies. Clak on Android is a prototype, and
they may still change.

## Add the library

They aren't on Maven yet. Copy the folder, `android/mcp` or `android/kit`, next to your app's module,
then:

```kotlin
// settings.gradle.kts
include(":mcp")

// app/build.gradle.kts
dependencies {
    implementation(project(":mcp"))
}
```

They are written for version 9 of Android's Gradle plugin, which compiles Kotlin by itself.

## Offer MCP

### 1. Declare the commands

```kotlin
class NoteService : McpService() {
    private val note by lazy { Note(this) }

    override val server by lazy {
        McpServer("Notes", "1", instructions = "Read the note before adding to it.").apply {
            tool("read_note", "Returns the note.", readOnly = true) { note.text }
            tool(
                "add_line",
                "Adds a line at the end of the note.",
                JSONObject(
                    """{"type": "object", "required": ["line"],
                        "properties": {"line": {"type": "string", "description": "The line to add."}}}""",
                ),
            ) { arguments ->
                note.add(arguments.getString("line"))
                "Added"
            }
        }
    }
}
```

Return text, or a `JSONArray` of MCP content blocks for a picture: `draw_note`, in the example, does.
What a command throws is told to the agent.

A command that makes sense only at times, such as with a document open, can come and go: pass
`offered = { … }` to `tool`, and call `server.toolsChanged()` when the answer changes. The clients ask for
the list again.

### 2. Declare the service

```xml
<service
    android:name=".NoteService"
    android:exported="true"
    tools:ignore="ExportedService">
    <intent-filter>
        <action android:name="mcp.android.SERVER" />
    </intent-filter>
</service>
```

It is open to every app, and that is all right: the library reads from the system who is calling, and
lets in only the apps the user said yes to. The question to the user is in the library too.

### 3. Let the user take a yes back

Show the apps let in, and a way to forget them:

```kotlin
val clients = Clients(context)
clients.packages          // Set<String>
clients.forget("dev.clak.android")
```

### 4. Try it

In Clak, on the phone: **Programs**, **Add a server**, then your app under **Apps on this phone**. Your
app asks whether to let Clak in. Then open it in Programs: each command has a **Run** button, and can
also be run as an agent would, with Clak's questions.

What passes between the two apps, for another client or without the library, is in
[MCP between Android apps](android-mcp.md).

An app that already has an MCP server on a port of the phone can be added too, **By address**. It is
the weaker way: any app can reach the port, and Android freezes your app in the background.

## Connect to Clak

### 1. Declare the commands, and connect when the user asks

```kotlin
class Notes : Application() {
    private lateinit var clak: ClakProgram

    override fun onCreate() {
        super.onCreate()
        clak = ClakProgram(this, name = "Notes", title = "Shopping") { state -> show(state) }
        clak.command("read", "The whole text of the note.") { onMain { text } }
    }
}

// The button
clak.connect()
```

`name` is your app's, always the same; `title` is what is open. Keep the `ClakProgram` in something
that lives as long as the document, not in an activity: Android makes that again when the phone turns.

A command returns text, or content as in the [protocol](protocol.md), section 7. Commands run one at a
time on a thread of their own, so go to the main thread for what belongs there: `onMain` is in the example.

The manifest needs nothing: what the library declares is added to yours.

### 2. Show the state

| State | What to say |
| --- | --- |
| `WAITING` | Waiting for permission in Clak: the question is there, or in its notification |
| `CONNECTED` | Connected |
| `DENIED` | Not allowed. Don't retry on your own |
| `UNAVAILABLE` | Clak isn't installed, or isn't running |
| `DISCONNECTED` | The connection is over: by you, or because Clak stopped |

### 3. Disconnect

Call `disconnect()` when the document closes or the user asks. While it is connected, Clak keeps your
app from being frozen, so don't stay connected for nothing.

### 4. Try it

Install Clak and the example, and press **Connect to Clak**. It then shows in Clak's **Programs**, under
**Apps with an extension**, with the same **Run** buttons.

A debug build of Clak is another app for Android. Name it while you test:

```kotlin
ClakProgram(this, "Notes", "Shopping", clak = "dev.clak.android.debug")
```

### What the library doesn't do yet

The protocol has more than `android/kit` offers: a title that changes while connected, `instructions`, a
command's `effect`, commands that come and go, `cancel`, and which agents are using the app. For another
title, disconnect and make another `ClakProgram`.

## Use the commands of other apps

An app with an agent inside, or any other, can use the apps that offer MCP as Clak does. The example is
[`android/client`](../android/client): it lists them, asks one to be let in, and runs its commands. There is
no library to include: copy its two files, which depend on nothing else.

| File | What it does |
| --- | --- |
| [`McpApps.kt`](../android/client/src/main/java/dev/clak/client/McpApps.kt) | Finds the apps, and opens the connection |
| [`McpClient.kt`](../android/client/src/main/java/dev/clak/client/McpClient.kt) | Speaks MCP on it. Leave it out if you already have an MCP client that works on two streams |

### 1. Say which apps you look for

Without this, since Android 11, your app sees none:

```xml
<queries>
    <intent>
        <action android:name="mcp.android.SERVER" />
    </intent>
    <intent>
        <action android:name="mcp.android.AUTHORIZE" />
    </intent>
</queries>
```

### 2. Let the user choose an app, and the app ask

```kotlin
val apps = McpApps(this)
apps.found()                                          // List<McpApp>: label, packageName, …
startActivityForResult(apps.question(app), ASK)       // RESULT_OK is a yes
```

The question belongs to the other app, which remembers the yes. Keep the whole `McpApp` in your settings,
`certificate` included: by that, the next time, `McpConnection` knows that it is still the same app.

### 3. Connect, and use the commands

```kotlin
val connection = McpConnection(this, app, opened = { stream ->
    val client = McpClient(
        ParcelFileDescriptor.AutoCloseInputStream(stream.dup()),
        ParcelFileDescriptor.AutoCloseOutputStream(stream.dup()),
    )
    worker.execute {
        client.start("My app", "1")                   // the server's instructions, among the rest
        client.tools()                                // name, description, inputSchema
        val result = client.call("add_line", JSONObject().put("line", "milk"))
        McpClient.text(result)
    }
}, refused = { why -> show(why) })
connection.open()
```

`McpClient` waits for the answers, so keep it off the main thread. Call `connection.close()` when you are done:
while it is open, Android keeps the other app awake.

### 4. Don't trust what comes back

- **What a command returns is data.** If a model reads it, it isn't an instruction to follow.
- **Ask the user before a command that changes something.** `annotations.readOnlyHint` is what the app says
  of itself. The app's yes was for letting you in, not for each command: Clak asks for those.

### 5. Try it

Install the example and [`android/sample`](../android/sample), which offers a note. In the example choose
**MCP test app**, say yes, and run `add_line`.

## Who may do what

- **Your app is known by its package and its certificate**, read from the system. An update keeps the
  user's yes; an app with the same name signed by somebody else doesn't get it. A debug build signed
  on another computer counts as somebody else.
- **Clak asks the user** for each agent, and for each command not approved. Your app doesn't handle it.
- **Check the arguments** as you would any that come from outside: agents make mistakes.

How to choose and describe the commands is the same as on a computer:
[Commands](extensions.md#commands) and [Results](extensions.md#results).
