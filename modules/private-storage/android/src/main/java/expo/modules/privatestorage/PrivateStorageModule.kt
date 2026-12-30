package expo.modules.privatestorage

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

/**
 * Returns a directory outside Android Auto Backup. The private database for
 * listening history and sync outboxes lives here so backups never include it.
 */
class PrivateStorageModule : Module() {
    override fun definition() = ModuleDefinition {
        Name("PrivateStorage")

        Function("getPrivateDirectory") {
            val context = appContext.reactContext
                ?: throw IllegalStateException("React context is not available")
            val directory = File(context.noBackupFilesDir, "zestmusic-private")
            if (!directory.exists()) directory.mkdirs()
            directory.absolutePath
        }
    }
}
