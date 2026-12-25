package dev.clak.client

import mcp.android.McpServer
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.IOException
import java.io.PipedInputStream
import java.io.PipedOutputStream
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** The client with the library's server (`android/mcp`), without a phone in between. */
class McpClientTest {
    private var open = false
    private val slow = CountDownLatch(1)
    private val server = McpServer("Notes", "1", "Read first.").apply {
        tool("read", "Reads.", readOnly = true) { "one\ntwo" }
        tool("add", "Adds.") { it.getString("line") }
        tool("draw", "Draws.") { JSONArray().put(JSONObject().put("type", "image").put("data", "AA==")) }
        tool("save", "Saves what is open.", offered = { open }) { "saved" }
        tool("wait", "Waits.") { slow.await() }
    }
    private val changed = CountDownLatch(1)
    private val ended = CountDownLatch(1)
    private val toServer = PipedOutputStream()
    private val fromServer = PipedInputStream()
    private val serverReads = PipedInputStream(toServer)
    private val serverWrites = PipedOutputStream(fromServer)
    private val serving = Thread {
        server.serve(serverReads, serverWrites)
        serverWrites.close()
    }.apply { start() }
    private val client = McpClient(fromServer, toServer, changed::countDown, ended::countDown)

    private fun names() = client.tools().map { it.getString("name") }

    @Test
    fun itFindsAndRunsTheTools() {
        assertEquals("Read first.", client.start("Test", "1").getString("instructions"))
        assertEquals(listOf("read", "add", "draw", "wait"), names())
        assertEquals("one\ntwo", McpClient.text(client.call("read")))
        assertEquals("a\nb", McpClient.text(client.call("add", JSONObject().put("line", "a\nb"))))
        assertEquals("AA==", McpClient.blocks(client.call("draw"), "image").single().getString("data"))
        assertTrue("without its argument", client.call("add").getBoolean("isError"))
        client.close()
        serving.join(5000)
        assertFalse(serving.isAlive)
    }

    @Test
    fun itHearsThatTheToolsHaveChanged() {
        client.start("Test", "1")
        assertTrue(client.call("save").getBoolean("isError"))
        open = true
        server.toolsChanged()
        assertTrue(changed.await(5, TimeUnit.SECONDS))
        assertTrue("save" in names())
        assertEquals("saved", McpClient.text(client.call("save")))
        client.close()
    }

    @Test
    fun whoWaitsIsToldWhenTheAppGoesAway() {
        client.start("Test", "1")
        assertThrows(IOException::class.java) { client.call("wait", seconds = 1) }
        // The app is ended while a command runs.
        Thread {
            Thread.sleep(200)
            serverWrites.close()
        }.start()
        assertThrows(IOException::class.java) { client.call("wait") }
        assertTrue(ended.await(5, TimeUnit.SECONDS))
        assertThrows(IOException::class.java) { client.tools() }
        slow.countDown()
        client.close()
    }
}
