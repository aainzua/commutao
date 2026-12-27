package app.commutao

import android.app.Activity
import android.content.Intent
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule.RCTDeviceEventEmitter
import com.facebook.react.uimanager.ViewManager
import java.lang.ref.WeakReference
import java.util.concurrent.Executors
import org.json.JSONArray
import org.json.JSONObject

private const val EXPORT = 4101
private const val IMPORT = 4102

class CommutaoPackage : ReactPackage {
    override fun createNativeModules(ctx: ReactApplicationContext): List<NativeModule> =
        listOf(CommutaoModule(ctx))

    override fun createViewManagers(ctx: ReactApplicationContext): List<ViewManager<*, *>> =
        emptyList()
}

class CommutaoModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
    private val store = Store(ctx)
    // Un solo hilo: los guardados llegan al disco en el orden en que se piden.
    private val worker = Executors.newSingleThreadExecutor()
    private var picker: Promise? = null
    private var exporting = ""

    init {
        active = WeakReference(ctx)
        ctx.addActivityEventListener(
            object : BaseActivityEventListener() {
                override fun onActivityResult(
                    activity: Activity?,
                    requestCode: Int,
                    resultCode: Int,
                    data: Intent?,
                ) {
                    if (requestCode != EXPORT && requestCode != IMPORT) return
                    val promise = picker ?: return
                    picker = null
                    val uri = data?.data
                    if (resultCode != Activity.RESULT_OK || uri == null) {
                        promise.resolve(null)
                        return
                    }
                    run(promise) {
                        val files = ctx.contentResolver
                        if (requestCode == IMPORT)
                            files.openInputStream(uri)!!.use {
                                it.readBytes().toString(Charsets.UTF_8)
                            }
                        else {
                            files.openOutputStream(uri, "wt")!!.use {
                                it.write(exporting.toByteArray())
                            }
                            "saved"
                        }
                    }
                }
            }
        )
    }

    override fun getName() = "Commutao"

    override fun getConstants() = mapOf("version" to BuildConfig.VERSION_NAME)

    @ReactMethod
    fun latestRelease(promise: Promise) = online(promise) { Updater.latest()?.toString() }

    @ReactMethod
    fun installUpdate(apk: String, sums: String, promise: Promise) =
        online(promise) { Updater.install(ctx, apk, sums) }

    /** En un hilo aparte: una descarga no puede retrasar los guardados. */
    private fun online(promise: Promise, block: () -> Any?) =
        Thread {
            try {
                promise.resolve(block())
            } catch (ex: Exception) {
                val code =
                    when (ex) {
                        is UpdateProblem -> ex.code
                        is java.io.IOException -> "network"
                        else -> "service"
                    }
                promise.reject(code, ex)
            }
        }.start()

    private fun run(promise: Promise, block: () -> Any?) =
        worker.execute {
            try {
                promise.resolve(block())
            } catch (ex: Exception) {
                promise.reject("storage", ex)
            }
        }

    @ReactMethod fun load(promise: Promise) = run(promise) { store.load() }

    @ReactMethod
    fun save(json: String, promise: Promise) =
        run(promise) {
            store.save(json)
            null
        }

    @ReactMethod fun inbox(promise: Promise) = run(promise) { store.inbox().toString() }

    @ReactMethod
    fun acknowledge(ids: String, promise: Promise) =
        run(promise) {
            val list = JSONArray(ids)
            store.acknowledge((0 until list.length()).map(list::getString).toSet())
            null
        }

    @ReactMethod
    fun configureReminder(config: String, promise: Promise) =
        run(promise) {
            Reminder.configure(ctx, JSONObject(config))
            null
        }

    @ReactMethod
    fun exportBackup(name: String, json: String, promise: Promise) {
        exporting = json
        pick(
            promise,
            EXPORT,
            Intent(Intent.ACTION_CREATE_DOCUMENT)
                .setType("application/json")
                .putExtra(Intent.EXTRA_TITLE, name),
        )
    }

    @ReactMethod
    fun importBackup(promise: Promise) =
        // Algunos gestores no etiquetan los .json, así que se valida el contenido al leerlo.
        pick(promise, IMPORT, Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*"))

    private fun pick(promise: Promise, code: Int, intent: Intent) {
        val activity = currentActivity
        if (activity == null || picker != null) {
            promise.reject("busy", "busy")
            return
        }
        picker = promise
        try {
            activity.startActivityForResult(intent.addCategory(Intent.CATEGORY_OPENABLE), code)
        } catch (ex: Exception) {
            picker = null
            promise.reject("storage", ex)
        }
    }

    @ReactMethod fun addListener(event: String) = Unit

    @ReactMethod fun removeListeners(count: Double) = Unit

    companion object {
        private var active = WeakReference<ReactApplicationContext>(null)

        /** Si la app está abierta, que recoja ya lo confirmado en el aviso. */
        fun inboxChanged() {
            active
                .get()
                ?.takeIf { it.hasActiveReactInstance() }
                ?.getJSModule(RCTDeviceEventEmitter::class.java)
                ?.emit("inboxChanged", null)
        }
    }
}
