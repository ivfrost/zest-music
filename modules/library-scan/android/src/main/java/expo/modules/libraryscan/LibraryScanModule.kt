package expo.modules.libraryscan

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.database.ContentObserver
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.DocumentsContract
import android.provider.MediaStore
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.util.Locale

private const val MEDIA_STORE_DEBOUNCE_MS = 1_500L

class ScannedSidecar : Record {
    @Field
    var uri = ""

    @Field
    var size = 0L

    @Field
    var lastModified = 0L
}

class ScannedAudioFile : Record {
    @Field
    var uri = ""

    @Field
    var name = ""

    @Field
    var size = 0L

    @Field
    var lastModified = 0L

    /** The `.lrc` next to this file with the same base name. */
    @Field
    var sidecar: ScannedSidecar? = null
}

class ScanDirectoryResult : Record {
    @Field
    var files: List<ScannedAudioFile> = emptyList()

    @Field
    var complete = true
}

/**
 * Walks a SAF folder tree on an IO thread so the JavaScript thread stays free
 * for the UI while a large library is checked.
 *
 * Each file URI is built with the same [DocumentsContract] helpers expo-file-system
 * uses for `Directory.list()`, so URIs match the rows already stored in SQLite.
 * `complete` is false when any directory could not be queried: the caller must
 * not treat unseen files as deleted after a partial walk.
 */
class LibraryScanModule : Module() {
    private val mainHandler = Handler(Looper.getMainLooper())
    private var mediaObserver: ContentObserver? = null
    private var observerContext: Context? = null
    private var pendingMediaChange = false
    private val notifyMediaChange = Runnable {
        pendingMediaChange = false
        sendEvent(
            "onMediaStoreChange",
            mapOf("reason" to "media-store"),
        )
    }

    override fun definition() = ModuleDefinition {
        Name("LibraryScan")
        Events("onMediaStoreChange")

        AsyncFunction("scanDirectory") Coroutine { uriString: String, extensions: List<String> ->
            val context = appContext.reactContext
                ?: throw IllegalStateException("React context is not available")
            val extensionSet = extensions.map { it.lowercase(Locale.US) }.toSet()

            withContext(Dispatchers.IO) {
                scan(context, uriString, extensionSet)
            }
        }

        AsyncFunction("startWatching") {
            val context = appContext.reactContext ?: return@AsyncFunction false
            if (!hasAudioPermission(context)) return@AsyncFunction false
            startMediaObserver(context)
            true
        }

        AsyncFunction("stopWatching") {
            stopMediaObserver()
        }

        OnDestroy {
            stopMediaObserver()
        }
    }

    private fun hasAudioPermission(context: Context): Boolean {
        val permission = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            Manifest.permission.READ_MEDIA_AUDIO
        } else {
            Manifest.permission.READ_EXTERNAL_STORAGE
        }
        return context.checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED
    }

    private fun startMediaObserver(context: Context) {
        if (mediaObserver != null) return

        val observer = object : ContentObserver(mainHandler) {
            override fun onChange(selfChange: Boolean) {
                scheduleMediaChange()
            }

            override fun onChange(selfChange: Boolean, uri: Uri?) {
                scheduleMediaChange()
            }

            override fun onChange(selfChange: Boolean, uri: Uri?, flags: Int) {
                scheduleMediaChange()
            }
        }

        val appContext = context.applicationContext
        val uris = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val volumes = MediaStore.getExternalVolumeNames(appContext)
            if (volumes.isEmpty()) {
                listOf(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI)
            } else {
                volumes.map { MediaStore.Audio.Media.getContentUri(it) }
            }
        } else {
            listOf(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI)
        }
        for (uri in uris) {
            appContext.contentResolver.registerContentObserver(uri, true, observer)
        }
        mediaObserver = observer
        observerContext = appContext
    }

    private fun stopMediaObserver() {
        val observer = mediaObserver
        mediaObserver = null
        pendingMediaChange = false
        mainHandler.removeCallbacks(notifyMediaChange)
        if (observer != null) {
            observerContext?.contentResolver?.unregisterContentObserver(observer)
        }
        observerContext = null
    }

    private fun scheduleMediaChange() {
        if (pendingMediaChange) return
        pendingMediaChange = true
        mainHandler.removeCallbacks(notifyMediaChange)
        mainHandler.postDelayed(notifyMediaChange, MEDIA_STORE_DEBOUNCE_MS)
    }

    private fun scan(
        context: Context,
        uriString: String,
        extensions: Set<String>,
    ): ScanDirectoryResult {
        val result = ScanDirectoryResult()
        val uri = try {
            Uri.parse(uriString)
        } catch (error: Exception) {
            result.complete = false
            return result
        }

        if (uri.scheme == "content" && DocumentsContract.isTreeUri(uri)) {
            val files = mutableListOf<ScannedAudioFile>()
            result.complete = walkTree(
                context,
                uri,
                DocumentsContract.getTreeDocumentId(uri),
                extensions,
                files,
            )
            result.files = files
            return result
        }

        val path = uri.path
        if (uri.scheme == "file" && path != null) {
            val root = File(path)
            if (root.isDirectory) {
                val files = mutableListOf<ScannedAudioFile>()
                result.complete = walkFile(root, extensions, files)
                result.files = files
                return result
            }
        }

        result.complete = false
        return result
    }

    private fun walkFile(
        directory: File,
        extensions: Set<String>,
        out: MutableList<ScannedAudioFile>,
    ): Boolean {
        val children = try {
            directory.listFiles()
        } catch (error: Exception) {
            null
        } ?: return false

        val sidecars = children
            .filter { it.isFile && isSidecarName(it.name) }
            .associate { child ->
                baseName(child.name) to ScannedSidecar().apply {
                    uri = "file://${child.absolutePath}"
                    size = child.length()
                    lastModified = child.lastModified()
                }
            }

        var complete = true
        for (child in children) {
            if (child.isDirectory) {
                if (!walkFile(child, extensions, out)) complete = false
                continue
            }
            if (!child.isFile || !isAudioName(child.name, extensions)) continue
            out.add(ScannedAudioFile().apply {
                uri = "file://${child.absolutePath}"
                name = child.name
                size = child.length()
                lastModified = child.lastModified()
                sidecar = sidecars[baseName(child.name)]
            })
        }
        return complete
    }

    private fun walkTree(
        context: Context,
        treeUri: Uri,
        documentId: String,
        extensions: Set<String>,
        out: MutableList<ScannedAudioFile>,
    ): Boolean {
        val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, documentId)
        val projection = arrayOf(
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_MIME_TYPE,
            DocumentsContract.Document.COLUMN_SIZE,
            DocumentsContract.Document.COLUMN_LAST_MODIFIED,
        )

        val directories = mutableListOf<String>()
        val sidecars = HashMap<String, ScannedSidecar>()
        val firstInDirectory = out.size
        try {
            val cursor = context.contentResolver.query(childrenUri, projection, null, null, null)
                ?: return false
            cursor.use {
                val idIndex = it.getColumnIndex(DocumentsContract.Document.COLUMN_DOCUMENT_ID)
                if (idIndex < 0) return false
                val nameIndex = it.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME)
                val mimeIndex = it.getColumnIndex(DocumentsContract.Document.COLUMN_MIME_TYPE)
                val sizeIndex = it.getColumnIndex(DocumentsContract.Document.COLUMN_SIZE)
                val modifiedIndex =
                    it.getColumnIndex(DocumentsContract.Document.COLUMN_LAST_MODIFIED)

                while (it.moveToNext()) {
                    val childId = it.getString(idIndex) ?: continue
                    val mime = if (mimeIndex >= 0) it.getString(mimeIndex) else null
                    if (mime == DocumentsContract.Document.MIME_TYPE_DIR) {
                        directories.add(childId)
                        continue
                    }

                    val name = if (nameIndex >= 0) it.getString(nameIndex) else null
                    if (name == null) continue
                    val byteSize = if (sizeIndex >= 0 && !it.isNull(sizeIndex)) {
                        it.getLong(sizeIndex)
                    } else {
                        0L
                    }
                    val modified = if (modifiedIndex >= 0 && !it.isNull(modifiedIndex)) {
                        it.getLong(modifiedIndex)
                    } else {
                        0L
                    }
                    if (isSidecarName(name)) {
                        sidecars[baseName(name)] = ScannedSidecar().apply {
                            uri = DocumentsContract.buildDocumentUriUsingTree(treeUri, childId)
                                .toString()
                            size = byteSize
                            lastModified = modified
                        }
                        continue
                    }
                    if (!isAudioName(name, extensions)) continue

                    out.add(ScannedAudioFile().apply {
                        uri = DocumentsContract.buildDocumentUriUsingTree(treeUri, childId).toString()
                        this.name = name
                        size = byteSize
                        lastModified = modified
                    })
                }
            }
        } catch (error: Exception) {
            return false
        }

        // A sidecar can be listed after its audio file.
        for (index in firstInDirectory until out.size) {
            out[index].sidecar = sidecars[baseName(out[index].name)]
        }

        var complete = true
        for (directoryId in directories) {
            if (!walkTree(context, treeUri, directoryId, extensions, out)) complete = false
        }
        return complete
    }

    private fun isSidecarName(name: String): Boolean = name.endsWith(".lrc", ignoreCase = true)

    private fun baseName(name: String): String =
        name.substringBeforeLast('.').lowercase(Locale.US)

    private fun isAudioName(name: String, extensions: Set<String>): Boolean {
        val dot = name.lastIndexOf('.')
        if (dot < 0 || dot == name.length - 1) return false
        return extensions.contains(name.substring(dot + 1).lowercase(Locale.US))
    }
}
