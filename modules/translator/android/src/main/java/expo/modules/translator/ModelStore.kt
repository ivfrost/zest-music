package expo.modules.translator

import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.DigestInputStream
import java.security.MessageDigest
import java.util.Base64
import java.util.zip.GZIPInputStream

internal class ModelFile(val role: String, val url: String, val size: Long, val md5: String)

/** One directory per direction, such as ru-en, holding a file per role. */
internal class ModelStore(private val root: File) {
  fun installed(): List<String> =
    root.list()?.filter { PAIR.matches(it) && usable(it) }?.sorted() ?: emptyList()

  fun remove(pair: String) {
    directory(pair).deleteRecursively()
  }

  /** All or nothing: a direction appears only once every file checked out. */
  fun download(pair: String, files: List<ModelFile>) {
    val target = directory(pair)
    val partial = File(root, pair + PARTIAL)
    partial.deleteRecursively()
    if (!partial.mkdirs()) throw IOException("No room for the model")
    try {
      files.forEach { fetch(it, File(partial, fileName(it.role))) }
      target.deleteRecursively()
      if (!partial.renameTo(target)) throw IOException("Could not keep the model")
    } finally {
      partial.deleteRecursively()
    }
  }

  /** The engine's settings for a downloaded direction, or null without it. */
  fun config(pair: String): String? {
    val directory = directory(pair)
    if (!usable(pair)) return null
    fun path(role: String) = File(directory, fileName(role)).absolutePath
    val split = File(directory, fileName("srcVocab")).exists()
    val source = path(if (split) "srcVocab" else "vocab")
    val target = path(if (split) "trgVocab" else "vocab")
    return """
      models: ["${path("model")}"]
      vocabs: ["$source", "$target"]
      shortlist: ["${path("lexicalShortlist")}", false]
      beam-size: 1
      normalize: 1.0
      word-penalty: 0
      max-length-break: 128
      mini-batch-words: 1024
      workspace: 128
      max-length-factor: 2.0
      skip-cost: true
      cpu-threads: 0
      quiet: true
      quiet-translation: true
      gemm-precision: int8shiftAlphaAll
    """.trimIndent()
  }

  private fun usable(pair: String) = File(directory(pair), fileName("model")).exists()

  /** The engine tells a file's format from its extension. */
  private fun fileName(role: String) = when (role) {
    "model", "lexicalShortlist" -> "$role.bin"
    else -> "$role.spm"
  }

  private fun directory(pair: String): File {
    require(PAIR.matches(pair)) { "Unknown direction" }
    return File(root, pair)
  }

  private fun fetch(file: ModelFile, to: File) {
    val connection = URL(file.url).openConnection() as HttpURLConnection
    connection.connectTimeout = 15_000
    connection.readTimeout = 30_000
    // Android's own default names the phone model. The same as src/lib/http.ts.
    connection.setRequestProperty("User-Agent", "ZestMusic/1.0 ( https://github.com/ivfrost/zest-music )")
    // The stored .gz is what was measured, so take it as it is.
    connection.setRequestProperty("Accept-Encoding", "identity")
    val packed = File(to.path + ".gz")
    try {
      if (connection.responseCode != 200) throw IOException("Download failed")
      val digest = MessageDigest.getInstance("MD5")
      DigestInputStream(connection.inputStream, digest).use { input ->
        packed.outputStream().use { input.copyTo(it) }
      }
      if (packed.length() != file.size ||
        Base64.getEncoder().encodeToString(digest.digest()) != file.md5
      ) {
        throw IOException("The download does not match")
      }
      GZIPInputStream(packed.inputStream()).use { input ->
        to.outputStream().use { input.copyTo(it) }
      }
    } finally {
      connection.disconnect()
      packed.delete()
    }
  }

  private companion object {
    const val PARTIAL = ".partial"
    val PAIR = Regex("[a-z]{2}-[a-z]{2}")
  }
}
