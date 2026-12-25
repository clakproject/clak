package dev.clak.client

import org.json.JSONArray
import org.json.JSONObject
import java.io.Closeable
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ExecutionException
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import java.util.concurrent.atomic.AtomicInteger

/**
 * An MCP client, as small as it can be: one JSON message per line, as over stdio. It knows nothing
 * of how the streams were opened. Its functions wait for the server: not on the main thread.
 *
 * [toolsChanged] and [ended] are called on the thread that reads: from there, don't wait for the
 * server.
 */
class McpClient(
    private val input: InputStream,
    private val output: OutputStream,
    private val toolsChanged: () -> Unit = {},
    private val ended: () -> Unit = {},
) : Closeable {
    private val waiting = ConcurrentHashMap<Int, CompletableFuture<JSONObject>>()
    private val last = AtomicInteger()

    @Volatile
    private var over = false

    /** Says hello, before anything else. Returns what the server says of itself. */
    fun start(name: String, version: String): JSONObject {
        Thread(::read, "mcp-client").start()
        val hello = ask(
            "initialize",
            JSONObject().put("protocolVersion", VERSION).put("capabilities", JSONObject())
                .put("clientInfo", JSONObject().put("name", name).put("version", version)),
        )
        say(JSONObject().put("method", "notifications/initialized"))
        return hello
    }

    /** The tools, as the server describes them: `name`, `description`, `inputSchema`. */
    fun tools(): List<JSONObject> {
        val tools = mutableListOf<JSONObject>()
        var page = JSONObject()
        while (true) {
            val answer = ask("tools/list", page)
            val some = answer.getJSONArray("tools")
            for (i in 0 until some.length()) tools += some.getJSONObject(i)
            val next = answer.optString("nextCursor").ifEmpty { return tools }
            page = JSONObject().put("cursor", next)
        }
    }

    /** Runs a tool: `content`, a list of blocks, and `isError`, if it is the tool that failed. */
    fun call(tool: String, arguments: JSONObject = JSONObject(), seconds: Long = 120): JSONObject =
        ask("tools/call", JSONObject().put("name", tool).put("arguments", arguments), seconds)

    /** Closes the two streams. */
    override fun close() {
        runCatching { output.close() }
        runCatching { input.close() }
    }

    private fun ask(method: String, parameters: JSONObject, seconds: Long = 20): JSONObject {
        val id = last.incrementAndGet()
        val answer = CompletableFuture<JSONObject>()
        waiting[id] = answer
        try {
            if (over) throw IOException(GONE)
            say(JSONObject().put("id", id).put("method", method).put("params", parameters))
            return answer.get(seconds, TimeUnit.SECONDS)
        } catch (_: TimeoutException) {
            throw IOException("The app didn't answer in $seconds seconds")
        } catch (error: ExecutionException) {
            throw error.cause ?: error
        } finally {
            waiting.remove(id)
        }
    }

    private fun say(message: JSONObject) = synchronized(output) {
        // JSON writes a new line inside a text as \n: a message is always one line.
        output.write("${message.put("jsonrpc", "2.0")}\n".toByteArray())
        output.flush()
    }

    private fun read() {
        runCatching {
            input.bufferedReader().forEachLine { line ->
                runCatching { JSONObject(line) }.getOrNull()?.let(::heard)
            }
        }
        over = true
        waiting.values.forEach { it.completeExceptionally(IOException(GONE)) }
        ended()
    }

    private fun heard(message: JSONObject) {
        val method = message.optString("method")
        when {
            method == "notifications/tools/list_changed" -> toolsChanged()
            // The server can ask too: only whether we are there, as we said that we can't do more.
            method.isNotEmpty() && message.has("id") -> {
                val reply = JSONObject().put("id", message.get("id"))
                if (method == "ping") {
                    reply.put("result", JSONObject())
                } else {
                    reply.put("error", JSONObject().put("code", -32601).put("message", "Method not found"))
                }
                say(reply)
            }
            else -> {
                val answer = waiting[message.optInt("id")] ?: return
                val error = message.optJSONObject("error")
                if (error != null) {
                    answer.completeExceptionally(IOException(error.optString("message")))
                } else {
                    answer.complete(message.optJSONObject("result") ?: JSONObject())
                }
            }
        }
    }

    companion object {
        private const val VERSION = "2025-11-25"
        private const val GONE = "The app has closed the connection"

        /** The text of a result, without its pictures. */
        fun text(result: JSONObject): String = blocks(result, "text").joinToString("\n") { it.optString("text") }

        /** A result's blocks of one type. */
        fun blocks(result: JSONObject, type: String): List<JSONObject> {
            val content = result.optJSONArray("content") ?: JSONArray()
            return (0 until content.length()).mapNotNull(content::optJSONObject).filter { it.optString("type") == type }
        }
    }
}
