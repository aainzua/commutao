package app.commutao

import android.content.Context
import android.util.AtomicFile
import java.io.File
import org.json.JSONArray
import org.json.JSONObject

/**
 * Dos ficheros con un único escritor cada uno. React Native escribe `state.json`. El aviso solo
 * añade a `inbox.json` y React Native lo incorpora al abrirse, así que nunca se pisan aunque el
 * aviso se pulse con la app abierta.
 */
class Store(context: Context) {
    private val state = AtomicFile(File(context.filesDir, "state.json"))
    private val inbox = AtomicFile(File(context.filesDir, "inbox.json"))

    fun load(): String? = read(state)

    fun save(json: String) = synchronized(lock) { write(state, json) }

    fun inbox(): JSONArray = JSONArray(read(inbox) ?: "[]")

    fun addToInbox(entry: JSONObject) =
        synchronized(lock) { write(inbox, inbox().put(entry).toString()) }

    /** Quita solo lo ya incorporado: puede haber entrado otro aviso entretanto. */
    fun acknowledge(ids: Set<String>) =
        synchronized(lock) {
            val all = inbox()
            val rest =
                (0 until all.length()).map(all::getJSONObject).filter { it.getString("id") !in ids }
            write(inbox, JSONArray(rest).toString())
        }

    private fun read(file: AtomicFile): String? =
        try {
            file.readFully().toString(Charsets.UTF_8)
        } catch (_: java.io.FileNotFoundException) {
            null
        }

    private fun write(file: AtomicFile, text: String) {
        val out = file.startWrite()
        try {
            out.write(text.toByteArray())
            file.finishWrite(out)
        } catch (ex: Exception) {
            file.failWrite(out)
            throw ex
        }
    }

    private companion object {
        val lock = Any()
    }
}
