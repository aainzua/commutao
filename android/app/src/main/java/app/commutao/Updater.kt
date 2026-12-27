package app.commutao

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.core.content.FileProvider
import java.io.File
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import org.json.JSONArray
import org.json.JSONObject

class UpdateProblem(val code: String) : Exception(code)

/** Busca e instala versiones publicadas en GitHub Releases. Es el único uso de Internet. */
object Updater {
    private const val APK = "Commutao.apk"
    private const val SUMS = "SHA256SUMS.txt"

    /** Última versión publicada, o null si todavía no hay ninguna. */
    fun latest(): JSONObject? {
        val url = "https://api.github.com/repos/${BuildConfig.UPDATE_REPO}/releases/latest"
        val release =
            open(url) { code, body ->
                when (code) {
                    200 -> JSONObject(body.readBytes().toString(Charsets.UTF_8))
                    404 -> null
                    else -> throw UpdateProblem("service")
                }
            } ?: return null
        val assets = release.getJSONArray("assets")
        return JSONObject()
            .put("version", release.getString("tag_name").removePrefix("v"))
            .put("notes", release.optString("body").trim())
            .put("apk", asset(assets, APK))
            .put("sums", asset(assets, SUMS))
    }

    /** Devuelve "permission" si antes hay que autorizar la instalación, o "started". */
    fun install(context: Context, apk: String, sums: String): String {
        val prefix = "https://github.com/${BuildConfig.UPDATE_REPO}/releases/download/"
        if (!apk.startsWith(prefix) || !sums.startsWith(prefix)) throw UpdateProblem("service")

        if (!context.packageManager.canRequestPackageInstalls()) {
            context.startActivity(
                Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + context.packageName),
                    )
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            )
            return "permission"
        }

        val expected =
            download(sums) { it.readBytes().toString(Charsets.UTF_8) }
                .lines()
                .map { it.trim().split(Regex("\\s+\\*?")) }
                .firstOrNull { it.size == 2 && it[1] == APK }
                ?.first() ?: throw UpdateProblem("checksum")

        val target = File(File(context.cacheDir, "updates").apply { mkdirs() }, APK)
        val digest = MessageDigest.getInstance("SHA-256")
        download(apk) { input ->
            target.outputStream().use { output ->
                val buffer = ByteArray(16384)
                while (true) {
                    val read = input.read(buffer)
                    if (read < 0) break
                    output.write(buffer, 0, read)
                    digest.update(buffer, 0, read)
                }
            }
        }
        if (!digest.digest().joinToString("") { "%02x".format(it) }.equals(expected, true)) {
            target.delete()
            throw UpdateProblem("checksum")
        }

        val uri = FileProvider.getUriForFile(context, "${context.packageName}.updater", target)
        context.startActivity(
            Intent(Intent.ACTION_VIEW)
                .setDataAndType(uri, "application/vnd.android.package-archive")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        )
        return "started"
    }

    private fun asset(assets: JSONArray, name: String): String =
        (0 until assets.length())
            .map(assets::getJSONObject)
            .firstOrNull { it.getString("name") == name }
            ?.getString("browser_download_url") ?: ""

    private fun <T> download(url: String, read: (InputStream) -> T): T =
        open(url) { code, body -> if (code == 200) read(body) else throw UpdateProblem("service") }

    private fun <T> open(url: String, read: (Int, InputStream) -> T): T {
        val conn = URL(url).openConnection() as HttpURLConnection
        try {
            conn.connectTimeout = 10000
            conn.readTimeout = 30000
            conn.setRequestProperty("User-Agent", "Commutao/${BuildConfig.VERSION_NAME}")
            val code = conn.responseCode
            val body = if (code < 400) conn.inputStream else conn.errorStream
            return (body ?: "".byteInputStream()).use { read(code, it) }
        } finally {
            conn.disconnect()
        }
    }
}
