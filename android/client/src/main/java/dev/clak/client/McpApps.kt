package dev.clak.client

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.content.pm.PackageManager
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.Message
import android.os.Messenger
import android.os.ParcelFileDescriptor
import android.system.Os
import android.system.OsConstants
import java.security.MessageDigest

// MCP between Android apps, version 1 (docs/android-mcp.md), from the client's side. To use it in
// an app of yours, copy this file and McpClient.kt, and the <queries> of the manifest.

private const val SERVER = "mcp.android.SERVER"
private const val AUTHORIZE = "mcp.android.AUTHORIZE"
private const val CONNECT = 1
private const val CONNECTED = 2
private const val STREAM = "stream"

/** How long an app has to start and answer. */
private const val OPENING = 20_000L

/** An app that offers MCP. Keep all of it: [certificate] says later that it is still the same app. */
class McpApp(val label: String, val packageName: String, val service: String, val certificate: String)

/** The apps on this phone that offer MCP. */
class McpApps(private val context: Context) {
    fun found(): List<McpApp> = context.packageManager.queryIntentServices(Intent(SERVER), 0).mapNotNull { info ->
        val service = info.serviceInfo?.takeIf { it.exported } ?: return@mapNotNull null
        val certificate = certificate(context, service.packageName) ?: return@mapNotNull null
        McpApp(info.loadLabel(context.packageManager).toString(), service.packageName, service.name, certificate)
    }.sortedBy { it.label.lowercase() }

    /**
     * The app's question to the user, whether to let this one in. Start it with
     * `startActivityForResult`, or the app can't know who is asking; `RESULT_OK` is a yes, also when
     * the user had already said it.
     */
    fun question(app: McpApp): Intent = Intent(AUTHORIZE).setPackage(app.packageName)
}

/**
 * A connection to [app], open until [close]: until then Android keeps the app awake. [opened] gets
 * the stream, which [close] ends: read and write on copies of it (`dup`). [refused] gets why there
 * isn't one. All on the main thread.
 */
class McpConnection(
    private val context: Context,
    private val app: McpApp,
    private val opened: (ParcelFileDescriptor) -> Unit,
    private val refused: (String) -> Unit,
) : ServiceConnection {
    private val main = Handler(Looper.getMainLooper())

    private var ours: ParcelFileDescriptor? = null
    private var allowed = false
    private var asked = false
    private var bound = false
    private val late = Runnable { refuse("the app didn't answer") }

    private val answers = Messenger(
        object : Handler(Looper.getMainLooper()) {
            override fun handleMessage(message: Message) {
                val stream = ours
                if (stream == null || allowed) return
                if (message.what != CONNECTED) return refuse("the app doesn't let this one in")
                allowed = true
                main.removeCallbacks(late)
                opened(stream)
            }
        },
    )

    fun open() {
        // Another app can take the name of the one the user chose, never its certificate.
        if (certificate(context, app.packageName) != app.certificate) return refuse("it isn't the app the user chose")
        val service = Intent(SERVER).setComponent(ComponentName(app.packageName, app.service))
        // Also when it returns false there is something to undo.
        bound = true
        main.postDelayed(late, OPENING)
        val there = runCatching { context.bindService(service, this, Context.BIND_AUTO_CREATE) }.getOrDefault(false)
        if (!there) refuse("the app doesn't offer MCP any more")
    }

    override fun onServiceConnected(name: ComponentName, binder: IBinder) {
        // Android starts again an app that crashed, but the stream is gone: open another connection.
        if (asked) return
        asked = true
        val (mine, theirs) = ParcelFileDescriptor.createSocketPair()
        ours = mine
        val message = Message.obtain(null, CONNECT).apply {
            data = Bundle().apply { putParcelable(STREAM, theirs) }
            replyTo = answers
        }
        val sent = runCatching { Messenger(binder).send(message) }
        // The app has its own copy. With this one open, we wouldn't notice when it goes away.
        theirs.close()
        if (sent.isFailure) refuse("the app stopped")
    }

    /** The stream ends by itself. */
    override fun onServiceDisconnected(name: ComponentName) = Unit

    override fun onNullBinding(name: ComponentName) = refuse("the app doesn't offer MCP any more")

    fun close() {
        main.removeCallbacks(late)
        ours?.let {
            // Closing isn't enough: it doesn't wake a thread that is reading a copy.
            runCatching { Os.shutdown(it.fileDescriptor, OsConstants.SHUT_RDWR) }
            it.close()
        }
        ours = null
        if (bound) runCatching { context.unbindService(this) }
        bound = false
    }

    private fun refuse(why: String) {
        close()
        refused(why)
    }
}

/** The SHA-256 of who signed an app, or of all of them. Null if it isn't installed. */
private fun certificate(context: Context, packageName: String): String? = runCatching {
    val signing = context.packageManager.getPackageInfo(packageName, PackageManager.GET_SIGNING_CERTIFICATES).signingInfo
    signing!!.apkContentsSigners.map { signer ->
        MessageDigest.getInstance("SHA-256").digest(signer.toByteArray()).joinToString("") { "%02x".format(it) }
    }.sorted().joinToString("+").ifEmpty { null }
}.getOrNull()
