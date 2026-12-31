package expo.modules.translator

import android.content.Context
import android.os.Build
import android.view.textclassifier.TextClassificationManager
import android.view.textclassifier.TextLanguage
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

private const val IDLE_RELEASE_SECONDS = 30L

/** Translates on the phone with downloaded models. Nothing here logs text. */
class TranslatorModule : Module() {
  // One thread owns the engine; downloads must not hold up translation.
  private val engine = Executors.newSingleThreadScheduledExecutor()
  private val downloads = Executors.newSingleThreadExecutor()
  private var idle: ScheduledFuture<*>? = null

  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "React context is not available" }

  private val store: ModelStore
    get() = ModelStore(File(context.noBackupFilesDir, "translation-models"))

  private val supported: Boolean
    get() = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P &&
      Build.SUPPORTED_ABIS.firstOrNull() == "arm64-v8a"

  override fun definition() = ModuleDefinition {
    Name("Translator")

    Function("isSupported") { supported }

    Function("installed") { store.installed() }

    AsyncFunction("remove") { pair: String, promise: Promise ->
      engine.execute {
        release()
        store.remove(pair)
        promise.resolve(null)
      }
    }

    AsyncFunction("download") { pair: String, files: List<Map<String, Any>>, promise: Promise ->
      downloads.execute {
        try {
          store.download(pair, files.map {
            ModelFile(
              it["role"] as String,
              it["url"] as String,
              (it["size"] as Number).toLong(),
              it["md5"] as String,
            )
          })
          promise.resolve(null)
        } catch (e: Exception) {
          promise.reject("ERR_DOWNLOAD", "Could not download the language", null)
        }
      }
    }

    /** The likeliest language of the text, or null where Android cannot tell. */
    AsyncFunction("detectLanguage") { text: String ->
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return@AsyncFunction null
      val classifier = context.getSystemService(TextClassificationManager::class.java).textClassifier
      val result = classifier.detectLanguage(TextLanguage.Request.Builder(text.take(20_000)).build())
      if (result.localeHypothesisCount == 0) return@AsyncFunction null
      val locale = result.getLocale(0)
      mapOf("code" to locale.language, "confidence" to result.getConfidenceScore(locale).toDouble())
    }

    /** `route` is one direction, or two that meet in English. Keeps line breaks. */
    AsyncFunction("translate") { text: String, route: List<String>, promise: Promise ->
      engine.execute { translate(text, route, promise) }
    }

    OnDestroy {
      engine.execute { release() }
      engine.shutdown()
      downloads.shutdown()
    }
  }

  private fun translate(text: String, route: List<String>, promise: Promise) {
    idle?.cancel(false)
    try {
      if (!supported) throw UnsupportedOperationException()
      val configs = route.map { store.config(it) }
      if (configs.isEmpty() || configs.any { it == null }) {
        promise.reject("ERR_MISSING_PACK", "The language is not downloaded", null)
        return
      }
      Engine.ensureLoaded()
      val lines = text.split('\n')
      val written = lines.filter { it.isNotBlank() }
      if (written.isEmpty()) {
        promise.resolve(text)
        return
      }
      val translated = Engine.translate(
        configs.map { it!!.encodeToByteArray() }.toTypedArray(),
        written.map { it.encodeToByteArray() }.toTypedArray(),
      ).map { it.decodeToString() }.iterator()
      promise.resolve(lines.joinToString("\n") { if (it.isBlank()) it else translated.next() })
    } catch (e: Throwable) {
      promise.reject("ERR_FAILED", "Translation failed", null)
    }
    // The models hold a lot of memory; let them go once the song is done.
    idle = engine.schedule({ release() }, IDLE_RELEASE_SECONDS, TimeUnit.SECONDS)
  }

  private fun release() {
    runCatching { Engine.release() }
  }
}
