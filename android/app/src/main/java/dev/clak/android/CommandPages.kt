package dev.clak.android

import android.graphics.BitmapFactory
import android.text.Editable
import android.text.InputType
import android.text.TextWatcher
import android.util.Base64
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.RadioButton
import android.widget.RadioGroup
import dev.clak.android.Ui.Kind
import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener

/** A program's commands, and who may run them. */
class CommandPages(private val activity: MainActivity, private val ui: Ui) {
    /** What the user wrote for a command, and what it returned: a question can come in between. */
    private class Draft {
        val fields = HashMap<String, String>()
        var running = false
        var answer: JSONObject? = null
    }

    private val drafts = HashMap<Place.Command, Draft>()

    /** The counts and version of the commands last asked for: others, other commands. */
    private var asked: String? = null

    /** The version of the command on the page, which is the one that Approve approves. */
    private var shown: String? = null

    private fun string(id: Int, vararg with: Any) = activity.getString(id, *with)

    private fun find(id: String) = HubState.list("resources").find { it.getString("id") == id }

    private fun tell(message: JSONObject) = Clak.hub.panel(message.toString())

    fun refresh(place: Place?) {
        val id = when (place) {
            is Place.Program -> place.id
            is Place.Command -> place.program
            is Place.Server -> HubState.list("connectors").find { it.getString("id") == place.id }?.text("resource_id")
            else -> null
        }
        val key = id?.let(::find)?.text("cache")
        if (key == null) {
            asked = null
            return
        }
        val counts = HubState.list("commands").find { it.getString("key") == key }.toString()
        if (counts == asked) return
        asked = counts
        tell(JSONObject().put("type", "commands").put("key", key))
    }

    // --- the list ---------------------------------------------------------------------------

    /** The commands of a program, by its id in the hub. */
    fun list(into: LinearLayout, id: String) {
        val program = find(id) ?: return
        ui.section(into, string(R.string.commands))
        for (command in commands(program)) {
            val name = command.getString("name")
            ui.card(into, { activity.go(Place.Command(id, name)) }) {
                ui.text(this, name, bold = true, mono = true)
                ui.quiet(this, command.text("description").orEmpty())
                when (command.getString("status")) {
                    "approved" -> ui.badge(this, string(R.string.state_approved), R.color.ok)
                    "off" -> ui.badge(this, string(R.string.state_off), R.color.danger)
                    else -> ui.badge(this, string(R.string.state_ask), R.color.caution)
                }
            }
        }
    }

    /** The ones it offers now, not those it had once. */
    private fun commands(program: JSONObject) =
        HubState.commands[program.text("cache")].orEmpty().filter { it.isNull("missing_since") }

    private fun gone(into: LinearLayout) {
        ui.title(into, string(R.string.programs), activity::back)
        ui.card(into) { ui.quiet(this, string(R.string.gone)) }
    }

    /** Whether the command on the page is another now: what it does must be read again. */
    fun changed(place: Place.Command): Boolean {
        val command = find(place.program)?.let(::commands)?.find { it.getString("name") == place.name } ?: return false
        return command.text("digest") != shown
    }

    // --- one command ------------------------------------------------------------------------

    fun command(into: LinearLayout, place: Place.Command) {
        shown = null
        val program = find(place.program) ?: return gone(into)
        val command = commands(program).find { it.getString("name") == place.name } ?: return gone(into)
        // A tap on this button can arrive after another version has been drawn.
        val digest = command.text("digest")
        shown = digest
        ui.title(into, place.name, activity::back)
        ui.text(into, command.text("description").orEmpty())

        ui.section(into, string(R.string.who_may))
        ui.card(into) { states(this, program.getString("cache"), command) }

        ui.section(into, string(R.string.try_it))
        val draft = drafts.getOrPut(place, ::Draft)
        val schema = command.optJSONObject("input_schema")?.optJSONObject("properties") ?: JSONObject()
        ui.card(into) {
            for (name in schema.keys()) field(this, name, schema.optJSONObject(name), draft)
            ui.button(this, string(R.string.run), Kind.MAIN) {
                if (digest == null) return@button
                run(place, draft) { done ->
                    Clak.hub.run(place.program, place.name, digest, arguments(schema, draft).toString(), done)
                }
            }.isEnabled = !draft.running && digest != null
            ui.button(this, string(R.string.run_as_agent)) {
                val request = JSONObject().put("op", "call").put("resource", program.getString("name"))
                    .put("tool", place.name).put("arguments", arguments(schema, draft))
                run(place, draft) { done -> Clak.hub.request(request.toString(), done) }
            }.isEnabled = !draft.running
        }
        if (draft.running) ui.quiet(into, string(R.string.running))
        draft.answer?.let { result(into, it) }
    }

    /** What happens when an agent runs it: the desktop's three choices. */
    private fun states(into: LinearLayout, key: String, command: JSONObject) {
        val now = when (command.getString("status")) {
            "approved" -> "approved"
            "off" -> "off"
            else -> "ask"
        }
        val group = RadioGroup(activity)
        for ((state, title, detail) in STATES) {
            val choice = RadioButton(activity).apply {
                id = View.generateViewId()
                tag = state
                text = activity.getString(title)
                minHeight = ui.size(R.dimen.target)
            }
            group.addView(choice, RadioGroup.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
            ui.quiet(group, string(detail)).setPadding(2 * ui.size(R.dimen.space_4), 0, 0, ui.size(R.dimen.space_2))
            if (state == now) group.check(choice.id)
        }
        group.setOnCheckedChangeListener { _, id ->
            val state = group.findViewById<View>(id)?.tag as String? ?: return@setOnCheckedChangeListener
            tell(
                JSONObject().put("type", "command_state").put("key", key).put("name", command.getString("name"))
                    // Approved as it was read here: if it has changed since, it isn't.
                    .put("state", state).put("digest", command.text("digest")),
            )
        }
        into.addView(group)
    }

    private fun field(into: LinearLayout, name: String, schema: JSONObject?, draft: Draft) {
        val type = when (schema?.optString("type")) {
            "integer", "number" ->
                InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_SIGNED or InputType.TYPE_NUMBER_FLAG_DECIMAL
            else -> InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE
        }
        val field = ui.field(into, name, draft.fields[name].orEmpty(), type, schema?.text("description").orEmpty(), mono = true)
        field.addTextChangedListener(
            object : TextWatcher {
                override fun beforeTextChanged(text: CharSequence?, start: Int, count: Int, after: Int) = Unit
                override fun onTextChanged(text: CharSequence?, start: Int, before: Int, count: Int) = Unit
                override fun afterTextChanged(text: Editable) {
                    draft.fields[name] = text.toString()
                }
            },
        )
    }

    /** Text as it is; anything else as JSON, or as text if not all of it is: the app will say what is wrong. */
    private fun arguments(schema: JSONObject, draft: Draft) = JSONObject().also { arguments ->
        for ((name, text) in draft.fields) {
            if (text.isEmpty()) continue
            val isText = types(schema.optJSONObject(name)) - "null" == setOf("string")
            arguments.put(name, if (isText) text else json(text) ?: text)
        }
    }

    /** What a parameter can be, also when it is optional: `["string", "null"]`, or an `anyOf` of the two. */
    private fun types(schema: JSONObject?): Set<String> {
        val type = schema?.opt("type")
        val either = schema?.optJSONArray("anyOf") ?: schema?.optJSONArray("oneOf")
        return when {
            type is String -> setOf(type)
            type is JSONArray -> List(type.length(), type::optString).toSet()
            either != null -> List(either.length(), either::optJSONObject).flatMap(::types).toSet()
            else -> emptySet()
        }
    }

    /** Null if [text] isn't JSON to its end: `10:30` begins with a number, and isn't one. */
    private fun json(text: String): Any? = runCatching {
        val tokens = JSONTokener(text)
        tokens.nextValue().takeIf { tokens.nextClean() == '\u0000' }
    }.getOrNull()

    private fun run(place: Place.Command, draft: Draft, call: (java.util.function.Consumer<String>) -> Unit) {
        draft.running = true
        draft.answer = null
        activity.call(call) { answer ->
            draft.running = false
            draft.answer = answer
            activity.redraw(place)
        }
        activity.redraw(place)
    }

    /** What the command returned: text, or blocks of text and images. */
    private fun result(into: LinearLayout, answer: JSONObject) {
        ui.section(into, string(R.string.result))
        ui.card(into) {
            val failed = !answer.optBoolean("ok")
            val content = if (failed) answer.opt("error") else answer.opt("content")
            if (failed || answer.optBoolean("is_error")) {
                ui.text(this, string(R.string.not_run), R.color.danger, bold = true)
            }
            val blocks = (content as? JSONArray)?.takeIf { it.optJSONObject(0)?.has("type") == true }?.objects()
            for (block in blocks.orEmpty()) {
                if (block.optString("type") == "image") image(this, block) else said(this, block.optString("text"))
            }
            if (blocks == null) {
                said(
                    this,
                    when (content) {
                        null, JSONObject.NULL, "" -> string(R.string.empty_result)
                        is JSONObject -> content.toString(2)
                        is JSONArray -> content.toString(2)
                        else -> content.toString()
                    },
                )
            }
        }
    }

    private fun said(into: LinearLayout, text: String) = ui.text(into, text).setTextIsSelectable(true)

    private fun image(into: LinearLayout, block: JSONObject) {
        val picture = runCatching {
            val bytes = Base64.decode(block.getString("data"), Base64.DEFAULT)
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
        }.getOrNull()
        if (picture == null) {
            said(into, block.optString("mimeType"))
            return
        }
        val view = ImageView(activity).apply {
            adjustViewBounds = true
            contentDescription = activity.getString(R.string.result)
            setImageBitmap(picture)
        }
        into.addView(view, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
    }

    private companion object {
        val STATES = listOf(
            Triple("approved", R.string.state_approved, R.string.state_approved_detail),
            Triple("ask", R.string.state_ask, R.string.state_ask_detail),
            Triple("off", R.string.state_off, R.string.state_off_detail),
        )
    }
}
