package expo.modules.translator

/** Call from one thread only: the loaded models are shared state. */
internal object Engine {
  private var loaded = false

  fun ensureLoaded() {
    if (loaded) return
    System.loadLibrary("zest_translator")
    loaded = true
  }

  /** One model config, or two that meet in English. */
  external fun translate(configs: Array<ByteArray>, lines: Array<ByteArray>): Array<ByteArray>

  external fun release()
}
