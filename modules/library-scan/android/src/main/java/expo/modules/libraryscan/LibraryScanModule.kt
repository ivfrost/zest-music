package expo.modules.libraryscan

import android.content.Context
import android.net.Uri
import android.provider.DocumentsContract
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.Locale

class ScannedAudioFile : Record {
    @Field
    var uri = ""

    @Field
    var name = ""

    @Field
    var size = 0L

    @Field
    var lastModified = 0L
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
    override fun definition() = ModuleDefinition {
        Name("LibraryScan")

        AsyncFunction("scanDirectory") Coroutine { uriString: String, extensions: List<String> ->
            val context = appContext.reactContext
                ?: throw IllegalStateException("React context is not available")
            val extensionSet = extensions.map { it.lowercase(Locale.US) }.toSet()

            withContext(Dispatchers.IO) {
                scan(context, uriString, extensionSet)
            }
        }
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

        result.complete = false
        return result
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
                    if (name == null || !isAudioName(name, extensions)) continue

                    out.add(ScannedAudioFile().apply {
                        uri = DocumentsContract.buildDocumentUriUsingTree(treeUri, childId).toString()
                        this.name = name
                        size = if (sizeIndex >= 0 && !it.isNull(sizeIndex)) {
                            it.getLong(sizeIndex)
                        } else {
                            0L
                        }
                        lastModified = if (modifiedIndex >= 0 && !it.isNull(modifiedIndex)) {
                            it.getLong(modifiedIndex)
                        } else {
                            0L
                        }
                    })
                }
            }
        } catch (error: Exception) {
            return false
        }

        var complete = true
        for (directoryId in directories) {
            if (!walkTree(context, treeUri, directoryId, extensions, out)) complete = false
        }
        return complete
    }

    private fun isAudioName(name: String, extensions: Set<String>): Boolean {
        val dot = name.lastIndexOf('.')
        if (dot < 0 || dot == name.length - 1) return false
        return extensions.contains(name.substring(dot + 1).lowercase(Locale.US))
    }
}
