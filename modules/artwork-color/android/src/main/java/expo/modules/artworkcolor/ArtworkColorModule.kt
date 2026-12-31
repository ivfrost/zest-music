package expo.modules.artworkcolor

import android.graphics.BitmapFactory
import android.net.Uri
import androidx.palette.graphics.Palette
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.Locale
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** Covers are decoded no larger than about this, on their longer side. */
private const val DECODE_SIZE = 128

class ArtworkColorModule : Module() {
    override fun definition() = ModuleDefinition {
        Name("ArtworkColor")

        // `#RRGGBB` of the dominant color of a cover file, or null when Palette
        // finds none (it ignores near black and near white).
        AsyncFunction("dominantColor") Coroutine { uriString: String ->
            withContext(Dispatchers.IO) { dominantColor(uriString) }
        }
    }

    private fun dominantColor(uriString: String): String? {
        val path = Uri.parse(uriString).path
            ?: throw IllegalArgumentException("Not a file URI")
        val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(path, options)

        val longest = maxOf(options.outWidth, options.outHeight)
        options.inSampleSize = 1
        while (longest / (options.inSampleSize * 2) >= DECODE_SIZE) {
            options.inSampleSize *= 2
        }
        options.inJustDecodeBounds = false
        val bitmap = BitmapFactory.decodeFile(path, options)
            ?: throw IllegalStateException("Cover could not be decoded")

        return try {
            Palette.from(bitmap).generate().dominantSwatch?.let {
                String.format(Locale.US, "#%06X", 0xFFFFFF and it.rgb)
            }
        } finally {
            bitmap.recycle()
        }
    }
}
