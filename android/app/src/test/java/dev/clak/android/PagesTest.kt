package dev.clak.android

import android.app.Activity
import android.app.Notification
import android.app.NotificationManager
import android.content.ComponentName
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ApplicationInfo
import android.content.pm.PackageInfo
import android.content.pm.PackageInstaller
import android.content.pm.Signature
import android.content.pm.SigningInfo
import android.graphics.Bitmap
import android.graphics.Canvas
import android.os.Looper
import android.provider.Settings
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.view.View
import android.view.View.MeasureSpec
import android.view.ViewGroup
import android.widget.EditText
import android.widget.RadioButton
import android.widget.TextView
import mcp.android.Contract
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.After
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TestName
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.android.controller.ActivityController
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.shadow.api.Shadow
import java.io.ByteArrayInputStream
import java.io.File
import java.io.IOException
import java.security.KeyStoreException
import java.time.Duration
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.function.Consumer
import javax.crypto.AEADBadTagException

/** A hub that only remembers what it is told, and answers with [reply]. */
private class FakeHub : Hub {
    val told = ArrayList<String>()
    var reply = "{}"

    override fun start(home: String, key: ByteArray) = 1
    override fun stop() = Unit
    override fun connect(socket: Int, packageName: String, certificate: String) = Unit
    override fun next(): String? = null
    override fun answer(id: String, answer: String, always: Boolean) = told.add("$id $answer $always")
    override fun panel(message: String) { told += message }
    override fun run(resource: String, tool: String, digest: String, arguments: String, done: Consumer<String>) {
        told += "$resource $tool $digest $arguments"
        done.accept(reply)
    }
    override fun request(request: String, done: Consumer<String>) { told += request }
    override fun servers(message: String, done: Consumer<String>) {
        told += message
        done.accept(reply)
    }
    override fun opened(id: String, socket: Int) = Unit
    override fun refused(id: String, why: String) { told += "$id $why" }
    override fun remote(message: String) { told += message }
    override fun version() = "0"
}

/**
 * The window as the user goes through it, on a simulated phone, with a [FakeHub]. Each test
 * leaves pictures of its pages in `build/pages`.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h800dp-xhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class PagesTest {
    @get:Rule
    val name = TestName()

    private val hub = FakeHub()
    private val now = System.currentTimeMillis() / 1000.0
    private lateinit var window: ActivityController<MainActivity>
    private lateinit var activity: MainActivity

    @Before
    fun open() {
        Clak.use(hub)
        HubState.stopped()
        shadowOf(RuntimeEnvironment.getApplication()).grantPermissions("android.permission.HIDE_OVERLAY_WINDOWS")
        window = Robolectric.buildActivity(MainActivity::class.java).setup()
        activity = window.get()
        // Where the user was outlives the window, and so the test before.
        activity.go(Place.Tab.STATUS)
    }

    @After
    fun close() {
        // Or it goes on asking the hub of the next test.
        window.pause().stop().destroy()
        Updates.reset()
        Updates.released = null
    }

    // --- the page, as the user sees it --------------------------------------------------------

    private fun settle() = shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(1))

    private fun views(from: View = activity.window.decorView): List<View> =
        listOf(from) + if (from is ViewGroup) (0 until from.childCount).flatMap { views(from.getChildAt(it)) } else listOf()

    private fun sees(text: String): Boolean {
        settle()
        return views().any { it is TextView && it.text.toString() == text }
    }

    /** Taps what has this text, or the card around it. */
    private fun tap(text: String) {
        settle()
        var view: View? = views().first { it is TextView && it.text.toString() == text }
        while (view != null && !view.hasOnClickListeners()) view = view.parent as? View
        assertNotNull("“$text” can't be tapped", view)
        view!!.performClick()
        settle()
    }

    private fun fields(): List<EditText> {
        settle()
        return views().filterIsInstance<EditText>()
    }

    private fun picture(of: String) {
        settle()
        val (width, height) = 822 to 1600
        val view = activity.window.decorView
        view.measure(MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY))
        view.layout(0, 0, width, height)
        val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        Canvas(bitmap).also {
            it.drawColor(activity.getColor(R.color.solid))
            view.draw(it)
        }
        val file = File("build/pages/${name.methodName}-$of.png")
        file.parentFile!!.mkdirs()
        file.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    // --- what the hub says ----------------------------------------------------------------------

    private fun say(message: String) {
        HubState.told(JSONObject(message))
        settle()
    }

    private fun anAppIsConnected(version: String = "v1") {
        HubState.running(1)
        say(
            """{"type":"state","broker":{"since":$now},"blocks":[],"pending":[],"commands":[{"key":"C","approved":1,"version":"$version"}],
            "sessions":[{"id":"s","label":"An agent","since":$now}],
            "resources":[{"id":"r","name":"notes","resource":{"app":"Notes","title":"com.example.notes"},
              "origin":{"kind":"connector","transport":"app","exe":"com.example.notes"},"cache":"C","since":$now,"tools":["read_note","add_line"]}],
            "connectors":[{"id":"c","name":"Notes","url":"app:com.example.notes/.Mcp#aa","tools":2,"enabled":true,"resource_id":"r",
              "state":"active","error":null}],
            "grants":[{"id":"g","resource_id":"r","session_id":"s","since":$now,"calls":3,"last_call":$now}],
            "apps":[]}""",
        )
        say(
            """{"type":"commands","key":"C","commands":[
            {"name":"read_note","digest":"d1","status":"approved","description":"Returns the note.","missing_since":null,
              "input_schema":{"type":"object"}},
            {"name":"add_line","digest":"d2","status":"new","description":"Adds a line.","missing_since":null,
              "input_schema":{"type":"object","properties":{"line":{"type":"string","description":"The line to add."}}}}]}""",
        )
    }

    private fun question(id: String) = JSONObject(
        """{"id":"$id","kind":"call","title":"An agent wants to run add_line","question":"Allow An agent to run “add_line” in Notes?",
        "warning":"A command you haven't approved yet.","note":"","who":[{"label":"Agent","value":"An agent"}],
        "what":[{"label":"Program","value":"Notes"}],"arguments":[{"label":"line","value":"milk"}],
        "tools":[{"name":"add_line","description":"Adds a line.","note":"new","changes":[],"parameters":[]}],
        "choices":{"scopes":[{"value":"once","label":"This call only"},{"value":"session","label":"This session"}],
          "always":null,"block":"Block Notes for An agent"}}""",
    )

    // --- the tests ------------------------------------------------------------------------------

    @Test
    fun theUserRunsACommand() {
        anAppIsConnected()
        activity.go(Place.Tab.PROGRAMS)
        picture("programs")
        tap("Notes")
        picture("program")
        assertTrue(hub.told.any { "\"commands\"" in it })

        tap("add_line")
        fields().single().setText("milk")
        hub.reply = """{"ok":true,"is_error":false,"content":"Added"}"""
        tap("Run")
        assertTrue("""r add_line d2 {"line":"milk"}""" in hub.told)
        assertTrue(sees("Added"))
        picture("command")

        // Approved as it was read: with the digest of this version.
        views().filterIsInstance<RadioButton>().first().performClick()
        assertTrue("\"state\":\"approved\"" in hub.told.last() && "\"digest\":\"d2\"" in hub.told.last())
    }

    /** The commands of Notes: only add_line, with these parameters. */
    private fun addLine(digest: String, description: String, properties: String) = say(
        """{"type":"commands","key":"C","commands":[{"name":"add_line","digest":"$digest","status":"new",
        "description":"$description","missing_since":null,"input_schema":{"type":"object","properties":$properties}}]}""",
    )

    private fun runButton() = views().filterIsInstance<TextView>().single { it.text.toString() == "Run" }

    @Test
    fun runBelongsToTheDefinitionOnThePage() {
        anAppIsConnected()
        activity.go(Place.Command("r", "add_line"))
        fields().single().setText("milk")
        val run = runButton()

        // The tap on the old page reaches its listener after the new page was drawn.
        addLine("d3", "Adds a line, then sends it.", """{"line":{"type":"string"}}""")
        assertTrue(sees("Adds a line, then sends it."))
        hub.reply = """{"ok":false,"error":"The command changed. Review it before running it again."}"""
        run.performClick()
        assertTrue(sees("The command changed. Review it before running it again."))
        assertTrue("""r add_line d2 {"line":"milk"}""" in hub.told)

        hub.reply = """{"ok":true,"content":"Sent"}"""
        tap("Run")
        assertTrue("""r add_line d3 {"line":"milk"}""" in hub.told)
        assertTrue(sees("Sent"))
    }

    @Test
    fun runNeedsADefinition() {
        anAppIsConnected()
        activity.go(Place.Command("r", "add_line"))
        say("""{"type":"commands","key":"C","commands":[{"name":"add_line","digest":null,"status":"new"}]}""")
        val run = runButton()
        assertFalse(run.isEnabled)
        val before = hub.told.size
        run.performClick()
        assertEquals(before, hub.told.size)
    }

    @Test
    fun whatTheUserWritesArrivesAsWritten() {
        anAppIsConnected()
        addLine(
            "d2", "Adds a line.",
            """{"line":{"type":["string","null"]},"title":{"anyOf":[{"type":"string"},{"type":"null"}]},
            "at":{},"count":{"type":"integer"},"tags":{"type":"array"}}""",
        )
        activity.go(Place.Command("r", "add_line"))
        val written = listOf("10", "true", "10:30", "3", "[1, 2]")
        fields().zip(written).forEach { (field, text) -> field.setText(text) }
        tap("Run")
        val prefix = "r add_line d2 "
        val sent = JSONObject(hub.told.last { it.startsWith(prefix) }.removePrefix(prefix))
        assertEquals("10", sent.get("line"))
        assertEquals("true", sent.get("title"))
        assertEquals("10:30", sent.get("at"))
        assertEquals(3, sent.get("count"))
        assertEquals(2, sent.getJSONArray("tags").length())
    }

    @Test
    fun aCommandThatChangesIsShownAgain() {
        anAppIsConnected()
        activity.go(Place.Command("r", "add_line"))
        fields().single().setText("milk")
        fun asks() = hub.told.count { "\"commands\"" in it }
        val before = asks()
        anAppIsConnected()
        assertEquals("nothing changed", before, asks())
        anAppIsConnected("v2")
        assertEquals(before + 1, asks())

        // Another version is read again before it is approved, and what was written stays.
        val line = """{"line":{"type":"string"}}"""
        addLine("d3", "Adds a line, then sends it.", line)
        assertTrue(sees("Adds a line, then sends it."))
        assertEquals("milk", fields().single().text.toString())
        views().filterIsInstance<RadioButton>().first().performClick()
        assertTrue("\"digest\":\"d3\"" in hub.told.last())

        // The same one isn't drawn again under the user's fingers.
        val field = fields().single()
        addLine("d3", "Adds a line, then sends it.", line)
        assertTrue(field === fields().single())
    }

    @Test
    fun aKeystoreThatFailsForAMomentLosesNothing() {
        val key = ByteArray(32) { 7 }
        var failures = 2
        assertTrue(key === Vault.read { if (failures-- > 0) throw KeyStoreException("busy") else key })
        assertNotNull(runCatching { Vault.read { throw KeyStoreException("busy") } }.exceptionOrNull())
        // Only what can't come back is made again.
        assertEquals(null, Vault.read { throw AEADBadTagException() })
        assertEquals(null, Vault.read { throw IllegalStateException(KeyPermanentlyInvalidatedException()) })
        assertEquals(null, Vault.read { throw IllegalArgumentException("bad base-64") })
    }

    @Test
    fun aHubStoppedWhileItStartsStaysStopped() {
        val starting = CountDownLatch(1)
        val stopped = CountDownLatch(1)
        Clak.use(object : Hub by hub {
            override fun start(home: String, key: ByteArray): Int {
                starting.await(5, TimeUnit.SECONDS)
                return 1
            }
            override fun stop() = stopped.countDown()
        })
        val service = Robolectric.buildService(HubService::class.java).create().startCommand(0, 1)
        service.destroy()
        starting.countDown()
        assertTrue(stopped.await(5, TimeUnit.SECONDS))
        settle()
        assertEquals(null, HubState.port)
    }

    @Test
    fun theUserAddsAServer() {
        HubState.running(1)
        // An app that offers MCP, and knows nothing of Clak.
        val app = RuntimeEnvironment.getApplication()
        val service = ComponentName("com.example.notes", "com.example.notes.Mcp")
        shadowOf(app.packageManager).run {
            installPackage(
                PackageInfo().apply {
                    packageName = service.packageName
                    applicationInfo = ApplicationInfo().apply {
                        packageName = service.packageName
                        name = "Notes"
                    }
                    signingInfo = Shadow.newInstanceOf(SigningInfo::class.java)
                    shadowOf(signingInfo).setSignatures(arrayOf(Signature("aa")))
                },
            )
            addServiceIfNotPresent(service).exported = true
            addIntentFilterForService(service, IntentFilter(Contract.SERVER))
        }
        activity.go(Place.Tab.PROGRAMS)
        tap("Add a server")
        assertTrue(sees("com.example.notes"))
        picture("add")

        // The app asks the user, and only then the hub knows of it.
        tap("com.example.notes")
        val asked = shadowOf(activity).nextStartedActivityForResult
        assertEquals(Contract.AUTHORIZE, asked.intent.action)
        assertTrue(hub.told.isEmpty())
        shadowOf(activity).receiveResult(asked.intent, Activity.RESULT_CANCELED, null)
        assertTrue(hub.told.isEmpty())
        hub.reply = """{"ok":true}"""
        tap("com.example.notes")
        shadowOf(activity).receiveResult(shadowOf(activity).nextStartedActivityForResult.intent, Activity.RESULT_OK, null)
        val added = JSONObject(hub.told.last())
        assertEquals("add_app", added.getString("do"))
        assertTrue(added.getString("address").startsWith("app:com.example.notes/com.example.notes.Mcp#"))
        assertFalse("back in Programs", sees("By address"))

        // By address: an error leaves what was written.
        tap("Add a server")
        fields().let { (name, address) ->
            name.setText("Weather")
            address.setText("https://example.com/mcp")
        }
        hub.reply = """{"ok":false,"error":"It doesn't answer."}"""
        tap("Try it and add it")
        assertTrue(sees("It doesn't answer."))
        assertEquals("https://example.com/mcp", fields()[1].text.toString())
        picture("error")
    }

    @Test
    fun aServerShowsHowItIs() {
        HubState.running(1)
        fun server(state: String) = say(
            """{"type":"state","broker":{"since":$now},"sessions":[],"grants":[],"blocks":[],"pending":[],"apps":[],"commands":[],
            "resources":[],"connectors":[{"id":"c","name":"Notes","url":"app:com.example.notes/.Mcp#aa","tools":3,"enabled":true,
              "resource_id":null,$state}]}""",
        )
        server(""""state":"active","error":null""")
        activity.go(Place.Tab.PROGRAMS)
        assertTrue(sees("3 commands"))
        tap("Notes")
        server(""""state":"unreachable","error":"the app stopped"""")
        assertTrue(sees("It can't be used now: the app stopped"))
        picture("unreachable")
        tap("Try again")
        assertEquals("""{"do":"retry","id":"c"}""", hub.told.last())
        tap("Turn off")
        assertEquals("""{"do":"enable","id":"c","on":false}""", hub.told.last())
    }

    @Test
    fun anAppWithAnExtensionCanBeForgotten() {
        HubState.running(1)
        say(
            """{"type":"state","broker":{"since":$now},"sessions":[],"grants":[],"blocks":[],"pending":[],"commands":[],"connectors":[],
            "resources":[{"id":"r","name":"draw","resource":{"app":"Draw","title":"Sketch"},"origin":{"kind":"package",
              "exe":"com.example.draw"},"key":"K","cache":"C","since":$now,"tools":["line"]}],
            "apps":[{"key":"K","name":"Draw","exe":"com.example.draw","since":$now},{"key":"Z","name":"Old","exe":"com.example.old","since":$now}]}""",
        )
        activity.go(Place.Tab.PROGRAMS)
        assertTrue("one connected, one away", sees("Sketch · 1 command") && sees("Old"))
        picture("programs")
        tap("Draw")
        tap("Forget this app")
        assertEquals("""{"type":"forget_app","key":"K"}""", hub.told.last())
    }

    @Test
    fun aQuestionIsNeverLost() {
        anAppIsConnected()
        val notices = shadowOf(activity.getSystemService(NotificationManager::class.java))
        HubState.asked(question("q"))
        assertTrue("it opens by itself", sees("Allow once"))
        picture("question")

        // Out of Clak it is a notification; back in, it is still there.
        window.pause().stop()
        assertEquals(1, notices.size())
        window.restart().start().resume()
        assertEquals(0, notices.size())
        assertTrue(sees("Allow once"))

        // Back isn't an answer: it waits in Status.
        activity.back()
        assertFalse(sees("Allow once"))
        picture("status")
        tap("An agent wants to run add_line")
        tap("Allow once")
        assertEquals("q once false", hub.told.last())
        assertFalse(sees("Allow once"))
    }

    @Test
    fun aYesFromTheNotification() {
        anAppIsConnected()
        val notices = Notices(activity)
        val manager = shadowOf(activity.getSystemService(NotificationManager::class.java))
        fun asked(change: JSONObject.() -> Unit = {}): Notification {
            val question = question("q").apply(change)
            HubState.asked(question)
            notices.ask(question)
            return manager.getNotification("q", Notices.QUESTION)
        }
        fun Notification.labels() = actions.map { it.title.toString() }

        val command = asked()
        assertEquals(listOf("Review", "Deny", "Allow once"), command.labels())
        assertTrue("only with the phone unlocked", command.actions.last().isAuthenticationRequired)
        val text = command.extras.getCharSequence(Notification.EXTRA_BIG_TEXT).toString()
        assertTrue(text, "haven't approved" in text && "line: milk" in text)
        val intent = shadowOf(command.actions.last().actionIntent).savedIntent
        Robolectric.buildService(HubService::class.java, intent).create().startCommand(0, 1)
        assertEquals("q once false", hub.told.last())
        assertEquals(0, manager.size())
        assertTrue(HubState.questions.isEmpty())

        assertEquals("Allow session", asked { put("kind", "use") }.labels().last())

        // What the notification can't say in full, or deserves a second look, is only on the page.
        val onlyOnThePage = listOf<JSONObject.() -> Unit>(
            { put("kind", "session").put("choices", JSONObject.NULL) },
            { put("kind", "use").put("choices", JSONObject.NULL) },
            { getJSONArray("tools").getJSONObject(0).put("effect", "destructive") },
            { getJSONArray("tools").getJSONObject(0).put("note", "changed") },
            { getJSONArray("arguments").getJSONObject(0).put("value", "milk ".repeat(60)) },
        )
        for (change in onlyOnThePage) assertEquals(listOf("Review", "Deny"), asked(change).labels())
    }

    private fun release(version: String, size: Int) =
        """{"tag_name":"v$version","assets":[{"name":"Clak_${version}_android.apk","size":$size,
        "browser_download_url":"https://github.com/clakproject/clak/releases/download/v$version/Clak_${version}_android.apk"}]}"""

    /** Until the thread that talks to GitHub has done, and the page knows. */
    private fun until(what: () -> Boolean) {
        val end = System.currentTimeMillis() + 10_000
        while (!what()) {
            assertTrue("it never happened: ${Updates.error}", System.currentTimeMillis() < end)
            Thread.sleep(10)
            settle()
        }
    }

    @Test
    fun aNewerReleaseIsOne() {
        assertTrue(Updates.isNewer("0.4.10", "0.4.9") && Updates.isNewer("1.0.0", "0.9.9"))
        assertFalse(Updates.isNewer("0.4.9", "0.4.9") || Updates.isNewer("0.4.8", "0.4.9") || Updates.isNewer("nightly", "0.4.9"))
        val good = release("0.5.1", 3)
        assertEquals("0.5.1", Updates.releaseOf(good)?.version)
        assertNull("another's", Updates.releaseOf(good.replace("clakproject", "someone")))
        assertNull("without the app", Updates.releaseOf(good.replace("_android", "_linux")))
        assertNull(Updates.releaseOf(good.replaceFirst("{", """{"prerelease":true,""")))
    }

    @Test
    fun theUserUpdatesClak() {
        activity.go(Place.Tab.SETTINGS)
        assertTrue(sees("A test build: it doesn't update itself."))

        Updates.released = true
        Updates.ask = { throw IOException("no network") }
        activity.draw()
        tap("Check now")
        until { Updates.error != null }
        assertTrue(sees("The update didn't work: no network"))
        Updates.ask = { Updates.Answer(release("99.0.0", 4), "e") }
        tap("Check now")
        until { Updates.newer != null }
        assertTrue(sees("Clak 99.0.0 is available"))
        picture("available")

        // First Android's permission, on its own page.
        shadowOf(activity.packageManager).setCanRequestPackageInstalls(false)
        tap("Install")
        assertEquals(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, shadowOf(activity).nextStartedActivity.action)
        shadowOf(activity.packageManager).setCanRequestPackageInstalls(true)

        // Cut short, it isn't installed.
        Updates.download = { ByteArrayInputStream(ByteArray(2)) }
        tap("Install")
        until { Updates.error != null }
        assertTrue(activity.packageManager.packageInstaller.mySessions.isEmpty())

        Updates.download = { ByteArrayInputStream(ByteArray(4)) }
        HubState.running(1)
        tap("Install")
        // The simulated Android installs nothing, and says so to the receiver.
        until { Updates.error != null }
        assertEquals("Android refused it", Updates.error)

        // Android asks: at once, because the user is here. Then a no isn't an error.
        fun said(status: Int, question: Intent? = null) = UpdateReceiver().onReceive(
            activity,
            Intent(UpdateReceiver.SAID).putExtra(UpdateReceiver.VERSION, "99.0.0")
                .putExtra(PackageInstaller.EXTRA_STATUS, status).putExtra(Intent.EXTRA_INTENT, question),
        )
        said(PackageInstaller.STATUS_PENDING_USER_ACTION, Intent("sure"))
        assertEquals("sure", shadowOf(RuntimeEnvironment.getApplication()).nextStartedActivity.action)
        said(PackageInstaller.STATUS_FAILURE_ABORTED)
        assertNull(Updates.error)
        assertFalse("nothing to start again", Updates.resumes(activity))
    }

    @Test
    fun anUpdateWaitsForAQuietMoment() {
        Updates.released = true
        Updates.ask = { Updates.Answer(release("99.0.0", 4), "e") }
        var downloads = 0
        Updates.download = { downloads++; ByteArrayInputStream(ByteArray(4)) }
        shadowOf(activity.packageManager).setCanRequestPackageInstalls(true)
        val notices = shadowOf(activity.getSystemService(NotificationManager::class.java))
        anAppIsConnected()
        window.pause().stop()

        Updates.tick(activity)
        until { Updates.newer != null }
        assertEquals("the user is told", 1, notices.size())
        HubState.running(1)
        HubState.told(JSONObject("""{"type":"state","sessions":[]}"""))
        Updates.tick(activity)
        settle()
        assertEquals("not unless the user wants", null, Updates.progress)

        Updates.automatic(activity, true)
        HubState.told(JSONObject("""{"type":"state","sessions":[{"id":"s"}]}"""))
        Updates.tick(activity)
        assertEquals("an agent is connected", null, Updates.progress)
        HubState.told(JSONObject("""{"type":"state","sessions":[]}"""))
        HubState.told(JSONObject("""{"type":"remote","on":true}"""))
        Updates.tick(activity)
        assertEquals("an agent could come", null, Updates.progress)
        HubState.told(JSONObject("""{"type":"remote"}"""))
        Updates.tick(activity)
        until { Updates.error != null }
        assertFalse("still the old Clak, with its hub", Updates.resumes(activity))
        Updates.tick(activity)
        settle()
        assertEquals("it doesn't insist", 1, downloads)

        // The new Clak starts the hub again, once.
        val app = RuntimeEnvironment.getApplication()
        app.getSharedPreferences("updates", 0).edit().putBoolean("resume", true).commit()
        UpdateReceiver().onReceive(app, Intent(Intent.ACTION_MY_PACKAGE_REPLACED))
        assertEquals(HubService::class.java.name, shadowOf(app).nextStartedService.component?.className)
        UpdateReceiver().onReceive(app, Intent(Intent.ACTION_MY_PACKAGE_REPLACED))
        assertNull(shadowOf(app).nextStartedService)
    }

    @Test
    fun remoteAccessThroughAnyTunnel() {
        HubState.running(1)
        activity.go(Place.Tab.SETTINGS)
        picture("settings")
        tap("Remote access")
        picture("off")
        tap("Turn on")
        assertTrue("without its settings nothing starts", hub.told.isEmpty())

        val (token, domain) = fields()
        token.setText("secret")
        tap("Turn on")
        assertTrue("the domain is needed too", hub.told.isEmpty())
        domain.setText("me.ngrok-free.dev")
        say("""{"type":"log","items":[]}""")
        assertSame("news don't take away what the user is writing", token, fields().first())
        tap("Turn on")
        assertEquals("""{"do":"on","tunnel":"ngrok","token":"secret","domain":"me.ngrok-free.dev"}""", hub.told.last())

        say("""{"type":"remote","error":"The authtoken isn't valid.","agents":[]}""")
        assertTrue(sees("The authtoken isn't valid."))
        tap("A tunnel of yours")
        picture("own")
        fields().let { (address, port) ->
            address.setText("https://clak.example.com")
            port.setText("8787")
        }
        tap("Turn on")
        val on = JSONObject(hub.told.last())
        assertEquals("own", on.getString("tunnel"))
        assertEquals("https://clak.example.com", on.getString("address"))
        assertEquals("8787", on.getString("port"))
    }

    @Test
    fun anAgentSignsInAndIsRevoked() {
        HubState.running(1)
        activity.go(Place.Remote)
        val state = """"type":"remote","on":true,"until":${now + 40000},"address":"https://clak.example.com/mcp""""
        say("""{$state,"pairing_until":null,"agents":[]}""")
        assertTrue(sees("https://clak.example.com/mcp"))
        picture("on")
        tap("Connect an agent")
        assertEquals("""{"do":"pair"}""", hub.told.last())

        say(
            """{$state,"pairing_until":${now + 600},
            "agents":[{"id":"x","name":"An agent","from":"agent.example.com","since":$now,"last":$now}]}""",
        )
        assertTrue(sees("Waiting for the agent") && sees("agent.example.com"))
        picture("signed-in")
        tap("Revoke")
        assertEquals("""{"do":"revoke","id":"x"}""", hub.told.last())
    }
}
