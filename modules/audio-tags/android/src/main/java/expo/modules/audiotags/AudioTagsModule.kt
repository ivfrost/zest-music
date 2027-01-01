package expo.modules.audiotags

import android.media.MediaExtractor
import android.media.MediaFormat
import android.net.Uri
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import org.jaudiotagger.audio.AudioFileIO
import org.jaudiotagger.audio.SupportedFileFormat
import org.jaudiotagger.audio.exceptions.CannotReadException
import org.jaudiotagger.audio.exceptions.InvalidAudioFrameException
import org.jaudiotagger.tag.FieldKey
import org.jaudiotagger.tag.Tag
import org.jaudiotagger.tag.TagTextField
import java.io.ByteArrayOutputStream
import java.io.File
import java.nio.ByteBuffer
import java.nio.charset.CharacterCodingException
import java.nio.charset.Charset
import java.security.MessageDigest
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import java.util.logging.Level
import java.util.logging.Logger
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Tag keys MusicBrainz Picard writes, per container: Vorbis comments (FLAC, Ogg),
 * MP4 freeform atoms and ID3v2 TXXX frames.
 */
private val ALBUM_ID_KEYS = listOf(
    "MUSICBRAINZ_ALBUMID",
    "----:com.apple.iTunes:MusicBrainz Album Id",
    "TXXX:MusicBrainz Album Id",
)
private val RELEASE_GROUP_ID_KEYS = listOf(
    "MUSICBRAINZ_RELEASEGROUPID",
    "----:com.apple.iTunes:MusicBrainz Release Group Id",
    "TXXX:MusicBrainz Release Group Id",
)
private val RECORDING_ID_KEYS = listOf(
    "MUSICBRAINZ_TRACKID",
    "----:com.apple.iTunes:MusicBrainz Track Id",
    "TXXX:MusicBrainz Track Id",
    "UFID:http://musicbrainz.org",
)
private val RELEASE_TRACK_ID_KEYS = listOf(
    "MUSICBRAINZ_RELEASETRACKID",
    "----:com.apple.iTunes:MusicBrainz Release Track Id",
    "TXXX:MusicBrainz Release Track Id",
)
private val ARTIST_ID_KEYS = listOf(
    "MUSICBRAINZ_ARTISTID",
    "----:com.apple.iTunes:MusicBrainz Artist Id",
    "TXXX:MusicBrainz Artist Id",
)
private val ALBUM_ARTIST_ID_KEYS = listOf(
    "MUSICBRAINZ_ALBUMARTISTID",
    "----:com.apple.iTunes:MusicBrainz Album Artist Id",
    "TXXX:MusicBrainz Album Artist Id",
)
private val RELEASE_TYPE_KEYS = listOf(
    "RELEASETYPE",
    "MUSICBRAINZ_ALBUMTYPE",
    "----:com.apple.iTunes:MusicBrainz Album Type",
    "TXXX:MusicBrainz Album Type",
)
/** Vorbis comment names that `FieldKey.LYRICS` does not cover. */
private val EXTRA_LYRICS_KEYS = listOf("UNSYNCEDLYRICS", "SYNCEDLYRICS")
private val COVER_EXTENSIONS = mapOf(
    "image/jpeg" to ".jpg",
    "image/jpg" to ".jpg",
    "image/png" to ".png",
    "image/webp" to ".webp",
    "image/gif" to ".gif",
    "image/bmp" to ".bmp",
)

class AudioTagsResult : Record {
    @Field
    var title = ""

    @Field
    var album = ""

    @Field
    var artists: List<String> = emptyList()

    @Field
    var albumArtists: List<String> = emptyList()

    @Field
    var trackNumber = 0

    @Field
    var discNumber = 0

    @Field
    var genres: List<String> = emptyList()

    @Field
    var durationSeconds = 0.0

    @Field
    var releaseType: List<String> = emptyList()

    @Field
    var releaseYear = 0

    @Field
    var musicBrainzAlbumId = ""

    @Field
    var musicBrainzReleaseGroupId = ""

    @Field
    var musicBrainzRecordingId = ""

    @Field
    var musicBrainzTrackId = ""

    @Field
    var musicBrainzArtistIds: List<String> = emptyList()

    @Field
    var musicBrainzAlbumArtistIds: List<String> = emptyList()

    @Field
    var artworkUri = ""

    @Field
    var urls: List<String> = emptyList()

    @Field
    var date = ""

    @Field
    var codec = ""

    @Field
    var sampleRate = 0

    @Field
    var bitsPerSample = 0
}

class AudioPropertiesResult : Record {
    @Field
    var mimeType = ""

    @Field
    var bitrate = 0

    @Field
    var sampleRate = 0

    @Field
    var bitsPerSample = 0

    @Field
    var durationSeconds = 0.0
}

private val URL_KEYS = listOf("PURL", "TXXX:purl", "WOAF", "WOAS")

/**
 * Reads embedded tags natively, so indexing does not cross the JS bridge for each
 * tag.
 *
 * The module opens the URI as a descriptor and parses `/proc/self/fd/<fd>`. That
 * path is a real file, so the parser can seek it and no copy of the audio file is
 * made. Embedded artwork goes to `files/covers/<sha256>`, the same directory and
 * key the JS writer uses. Covers therefore keep one file per image.
 */
class AudioTagsModule : Module() {
    /** Release identity -> cover URI already written during this scan. */
    private val artworkCache = ConcurrentHashMap<String, String>()

    /** Serializes the first cover write for each release across tag readers. */
    private val artworkLocks = ConcurrentHashMap<String, Any>()

    override fun definition() = ModuleDefinition {
        Name("AudioTags")

        Function("clearArtworkCache") {
            artworkCache.clear()
            artworkLocks.clear()
        }

        // jaudiotagger logs every metadata block at INFO, which is noise for each file.
        OnCreate {
            Logger.getLogger("org.jaudiotagger").level = Level.OFF
        }

        // Lyrics only: no artwork and no other tags. Null means this parser
        // cannot read the format and the caller should use its own.
        AsyncFunction("readLyrics") Coroutine { uriString: String ->
            val context = appContext.reactContext
                ?: throw IllegalStateException("React context is not available")
            val uri = Uri.parse(uriString)
            val extension = extensionOf(uri)

            withContext(Dispatchers.IO) {
                if (SupportedFileFormat.values().none { it.filesuffix == extension }) {
                    return@withContext null
                }
                val descriptor = context.contentResolver.openFileDescriptor(uri, "r")
                    ?: throw IllegalStateException("Provider returned no descriptor")
                descriptor.use {
                    try {
                        val tag = AudioFileIO.readAs(
                            File("/proc/self/fd/${it.fd}"),
                            extension,
                        ).tag
                        (all(tag, FieldKey.LYRICS) + allMatching(tag, EXTRA_LYRICS_KEYS))
                            .distinct()
                    } catch (error: CannotReadException) {
                        null
                    } catch (error: InvalidAudioFrameException) {
                        null
                    }
                }
            }
        }

        // A small text file such as an .lrc. Null when too large or binary.
        AsyncFunction("readText") Coroutine { uriString: String, maxBytes: Int ->
            val context = appContext.reactContext
                ?: throw IllegalStateException("React context is not available")

            withContext(Dispatchers.IO) {
                val input = context.contentResolver.openInputStream(Uri.parse(uriString))
                    ?: throw IllegalStateException("Provider returned no stream")
                input.use {
                    val bytes = ByteArrayOutputStream()
                    val buffer = ByteArray(8192)
                    while (bytes.size() <= maxBytes) {
                        val count = it.read(buffer)
                        if (count < 0) break
                        bytes.write(buffer, 0, count)
                    }
                    if (bytes.size() > maxBytes) null else decodeText(bytes.toByteArray())
                }
            }
        }

        // The stream's own format, for any container Android can demux.
        AsyncFunction("readProperties") Coroutine { uriString: String ->
            val context = appContext.reactContext
                ?: throw IllegalStateException("React context is not available")

            withContext(Dispatchers.IO) {
                val extractor = MediaExtractor()
                try {
                    extractor.setDataSource(context, Uri.parse(uriString), null)
                    val format = (0 until extractor.trackCount)
                        .map { extractor.getTrackFormat(it) }
                        .firstOrNull {
                            it.getString(MediaFormat.KEY_MIME).orEmpty().startsWith("audio/")
                        }
                        ?: throw IllegalStateException("No audio track")
                    fun number(key: String) =
                        if (format.containsKey(key)) format.getInteger(key) else 0

                    AudioPropertiesResult().apply {
                        mimeType = format.getString(MediaFormat.KEY_MIME).orEmpty()
                        bitrate = number(MediaFormat.KEY_BIT_RATE)
                        sampleRate = number(MediaFormat.KEY_SAMPLE_RATE)
                        bitsPerSample = number("bits-per-sample")
                        durationSeconds =
                            if (format.containsKey(MediaFormat.KEY_DURATION)) {
                                format.getLong(MediaFormat.KEY_DURATION) / 1_000_000.0
                            } else {
                                0.0
                            }
                    }
                } finally {
                    extractor.release()
                }
            }
        }

        AsyncFunction("read") Coroutine { uriString: String ->
            val context = appContext.reactContext
                ?: throw IllegalStateException("React context is not available")

            val uri = Uri.parse(uriString)
            val extension = extensionOf(uri)

            // Parsing tags and writing embedded covers is blocking disk IO.
            // Keep it off the JavaScript thread so the UI stays responsive.
            withContext(Dispatchers.IO) {
                val descriptor = context.contentResolver.openFileDescriptor(uri, "r")
                    ?: throw IllegalStateException("Provider returned no descriptor")

                try {
                    val audioFile = AudioFileIO.readAs(
                        File("/proc/self/fd/${descriptor.fd}"),
                        extension,
                    )
                    val tag = audioFile.tag
                    val header = audioFile.audioHeader

                    AudioTagsResult().apply {
                        title = first(tag, FieldKey.TITLE).orEmpty()
                        album = first(tag, FieldKey.ALBUM).orEmpty()
                        artists = all(tag, FieldKey.ARTIST)
                        albumArtists = all(tag, FieldKey.ALBUM_ARTIST)
                        trackNumber = trackNumber(tag)
                        discNumber = discNumber(tag)
                        genres = all(tag, FieldKey.GENRE)
                        durationSeconds = header?.preciseTrackLength ?: 0.0
                        releaseType = allMatching(tag, RELEASE_TYPE_KEYS)
                        releaseYear = releaseYear(tag)
                        musicBrainzAlbumId = firstMatching(tag, ALBUM_ID_KEYS)
                        musicBrainzReleaseGroupId = firstMatching(tag, RELEASE_GROUP_ID_KEYS)
                        musicBrainzRecordingId = firstMatching(tag, RECORDING_ID_KEYS)
                        musicBrainzTrackId = firstMatching(tag, RELEASE_TRACK_ID_KEYS)
                        musicBrainzArtistIds = allMatching(tag, ARTIST_ID_KEYS)
                        musicBrainzAlbumArtistIds = allMatching(tag, ALBUM_ARTIST_ID_KEYS)
                        urls = all(tag, FieldKey.COMMENT) + allMatching(tag, URL_KEYS)
                        date = first(tag, FieldKey.YEAR).orEmpty()
                        codec = header?.encodingType.orEmpty()
                        sampleRate = header?.sampleRateAsNumber ?: 0
                        bitsPerSample = header?.bitsPerSample ?: 0
                        val artworkKey = releaseArtworkKey(tag)
                        val artworkLock = artworkLocks.computeIfAbsent(artworkKey) { Any() }
                        artworkUri = try {
                            synchronized(artworkLock) {
                                cachedArtwork(artworkKey)
                                    ?: storeArtwork(tag, context.filesDir).also { uri ->
                                        if (uri.isNotEmpty()) artworkCache[artworkKey] = uri
                                    }
                            }
                        } finally {
                            artworkLocks.remove(artworkKey, artworkLock)
                        }
                    }
                } finally {
                    descriptor.close()
                }
            }
        }
    }

    private fun extensionOf(uri: Uri): String =
        uri.lastPathSegment
            ?.substringAfterLast('.', "")
            ?.lowercase(Locale.US)
            .orEmpty()

    /** Decodes by byte order mark, then strict UTF-8, then Windows-1252. */
    private fun decodeText(bytes: ByteArray): String? {
        fun startsWith(vararg mark: Int) =
            bytes.size >= mark.size && mark.indices.all { bytes[it] == mark[it].toByte() }
        fun decode(charset: Charset, skip: Int) =
            String(bytes, skip, bytes.size - skip, charset)

        if (startsWith(0xEF, 0xBB, 0xBF)) return decode(Charsets.UTF_8, 3)
        if (startsWith(0xFF, 0xFE)) return decode(Charsets.UTF_16LE, 2)
        if (startsWith(0xFE, 0xFF)) return decode(Charsets.UTF_16BE, 2)
        if (bytes.contains(0.toByte())) return null

        return try {
            Charsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString()
        } catch (error: CharacterCodingException) {
            decode(Charset.forName("windows-1252"), 0)
        }
    }

    private fun first(tag: Tag?, key: FieldKey): String? =
        tag?.let { runCatching { it.getFirst(key) }.getOrNull() }
            ?.trim()
            ?.ifEmpty { null }

    private fun all(tag: Tag?, key: FieldKey): List<String> =
        tag?.let { runCatching { it.getAll(key) }.getOrNull() }
            .orEmpty()
            .map { it.trim() }
            .filter { it.isNotEmpty() }
            .distinct()

    private fun firstMatching(tag: Tag?, keys: List<String>): String =
        keys.firstNotNullOfOrNull { key ->
            tag?.let { runCatching { it.getFirst(key) }.getOrNull() }
                ?.trim()
                ?.ifEmpty { null }
        }.orEmpty()

    private fun allMatching(tag: Tag?, keys: List<String>): List<String> =
        keys.flatMap { key ->
            tag?.let { runCatching { it.getFields(key) }.getOrNull() }
                .orEmpty()
                .map { field ->
                    ((field as? TagTextField)?.content ?: field.toString()).trim()
                }
                .filter { it.isNotEmpty() }
        }.distinct()

    private fun trackNumber(tag: Tag?): Int {
        val raw = first(tag, FieldKey.TRACK) ?: return 0
        return raw.substringBefore('/').trim().toIntOrNull() ?: 0
    }

    private fun discNumber(tag: Tag?): Int {
        val raw = first(tag, FieldKey.DISC_NO) ?: return 0
        return raw.substringBefore('/').trim().toIntOrNull() ?: 0
    }

    private fun releaseYear(tag: Tag?): Int {
        val raw = first(tag, FieldKey.YEAR) ?: return 0
        return Regex("""\b(1[5-9]\d{2}|20\d{2})\b""").find(raw)?.value?.toIntOrNull() ?: 0
    }

    private fun cachedArtwork(key: String): String? {
        val uri = artworkCache[key] ?: return null
        val path = runCatching { Uri.parse(uri).path }.getOrNull()
        if (path != null && File(path).exists()) return uri
        artworkCache.remove(key, uri)
        return null
    }

    /** Mirrors the release identity used by the JS indexer. */
    private fun releaseArtworkKey(tag: Tag?): String {
        val albumId = firstMatching(tag, ALBUM_ID_KEYS)
        if (albumId.isNotEmpty()) return "mb:$albumId"

        val album = first(tag, FieldKey.ALBUM).orEmpty()
        val types = allMatching(tag, RELEASE_TYPE_KEYS)
            .joinToString(" ")
            .lowercase(Locale.US)
        val type = when {
            types.contains("single") -> "single"
            types.contains("ep") -> "ep"
            types.contains("album") -> "album"
            else -> "unknown"
        }
        return "title:$album\u0000$type"
    }

    private fun storeArtwork(tag: Tag?, filesDir: File?): String {
        if (tag == null) return ""
        val artwork = runCatching { tag.firstArtwork }.getOrNull() ?: return ""
        val data = runCatching { artwork.binaryData }.getOrNull() ?: return ""
        if (data.isEmpty()) return ""

        val digest = MessageDigest.getInstance("SHA-256").digest(data)
        val hash = digest.joinToString("") { String.format(Locale.US, "%02x", it) }
        val extension = COVER_EXTENSIONS[artwork.mimeType?.lowercase(Locale.US)] ?: ".img"

        val directory = File(filesDir, "covers")
        if (!directory.isDirectory) directory.mkdirs()
        val file = File(directory, "$hash$extension")
        if (!file.exists()) file.writeBytes(data)

        return "file://${file.absolutePath}"
    }
}
