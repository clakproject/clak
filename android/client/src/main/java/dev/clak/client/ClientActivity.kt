package dev.clak.client

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.graphics.BitmapFactory
import android.os.Bundle
import android.os.ParcelFileDescriptor
import android.util.Base64
import android.widget.Button
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONObject
import java.util.concurrent.Executors

/**
 * The smallest app that uses the commands of the others: it shows the apps that offer MCP, asks the
 * one the user taps to be let in, and runs its commands. An agent would choose them instead.
 */
class ClientActivity : Activity() {
    private lateinit var state: TextView
    private lateinit var list: LinearLayout
    private lateinit var picture: ImageView

    /** What waits for the other app stays off the main thread. */
    private val worker = Executors.newSingleThreadExecutor()
    private var asking: McpApp? = null
    private var connection: McpConnection? = null
    private var client: McpClient? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.client)
        state = findViewById(R.id.state)
        list = findViewById(R.id.list)
        picture = findViewById(R.id.picture)
        showApps()
    }

    override fun onDestroy() {
        disconnect()
        worker.shutdown()
        super.onDestroy()
    }

    // --- the apps -----------------------------------------------------------------------------

    private fun showApps(why: String? = null) {
        disconnect()
        list.removeAllViews()
        picture.setImageDrawable(null)
        val apps = McpApps(this)
        val found = apps.found()
        state.text = why ?: getString(if (found.isEmpty()) R.string.no_apps else R.string.choose)
        for (app in found) {
            button(app.label) {
                asking = app
                @Suppress("DEPRECATION")
                startActivityForResult(apps.question(app), ASK)
            }
        }
        button(getString(R.string.look_again)) { showApps() }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(request: Int, result: Int, data: Intent?) {
        val app = asking ?: return
        asking = null
        if (result == RESULT_OK) connect(app) else showApps(getString(R.string.said_no, app.label))
    }

    // --- the connection -----------------------------------------------------------------------

    private fun connect(app: McpApp) {
        disconnect()
        state.text = getString(R.string.connecting, app.label)
        connection = McpConnection(this, app, ::connected) { why -> showApps(getString(R.string.failed, why)) }.also { it.open() }
    }

    private fun connected(stream: ParcelFileDescriptor) {
        lateinit var mine: McpClient
        mine = McpClient(
            ParcelFileDescriptor.AutoCloseInputStream(stream.dup()),
            ParcelFileDescriptor.AutoCloseOutputStream(stream.dup()),
            toolsChanged = { runOnUiThread { if (client === mine) showTools(mine) } },
            ended = { runOnUiThread { if (client === mine) showApps(getString(R.string.ended)) } },
        )
        client = mine
        work({ mine.start(getString(R.string.app_name), "1") }) { showTools(mine) }
    }

    private fun disconnect() {
        val last = client
        client = null
        connection?.close()
        connection = null
        last?.close()
    }

    // --- its commands -------------------------------------------------------------------------

    private fun showTools(from: McpClient) = work({ from.tools() }) { tools ->
        list.removeAllViews()
        state.text = getString(R.string.commands)
        for (tool in tools) button(tool.getString("name")) { ask(from, tool) }
        button(getString(R.string.disconnect)) { showApps() }
    }

    /** What the command does, and its arguments, before running it. */
    private fun ask(from: McpClient, tool: JSONObject) {
        val name = tool.getString("name")
        val takes = tool.optJSONObject("inputSchema")?.optJSONObject("properties")
        val arguments = EditText(this).apply { setText(R.string.no_arguments) }
        val dialog = AlertDialog.Builder(this).setTitle(name).setNegativeButton(android.R.string.cancel, null)
        if (takes == null || takes.length() == 0) {
            dialog.setMessage(tool.optString("description"))
        } else {
            dialog.setMessage(getString(R.string.arguments, tool.optString("description"), takes.toString(2))).setView(arguments)
        }
        dialog.setPositiveButton(R.string.run) { _, _ ->
            work({ from.call(name, JSONObject(arguments.text.toString())) }, ::show)
        }.show()
    }

    private fun show(result: JSONObject) {
        val text = McpClient.text(result)
        state.text = if (result.optBoolean("isError")) getString(R.string.failed, text) else text
        val image = McpClient.blocks(result, "image").firstOrNull()?.let { Base64.decode(it.getString("data"), Base64.DEFAULT) }
        picture.setImageBitmap(image?.let { BitmapFactory.decodeByteArray(it, 0, it.size) })
    }

    // --- helpers ------------------------------------------------------------------------------

    /** Does [what] on the worker, and [then] on the main thread, if the connection is still the same. */
    private fun <T> work(what: () -> T, then: (T) -> Unit) {
        val now = client
        worker.execute {
            val done = runCatching(what)
            runOnUiThread {
                if (client !== now) return@runOnUiThread
                done.onSuccess(then).onFailure { state.text = getString(R.string.failed, it.message ?: it.toString()) }
            }
        }
    }

    private fun button(words: String, tapped: () -> Unit) {
        list.addView(
            Button(this).apply {
                text = words
                isAllCaps = false
                setOnClickListener { tapped() }
            },
        )
    }

    private companion object {
        const val ASK = 1
    }
}
