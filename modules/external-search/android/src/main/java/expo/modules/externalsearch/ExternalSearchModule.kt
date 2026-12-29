package expo.modules.externalsearch

import android.content.Intent
import android.net.Uri
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Starts activities in other apps by package name.
 *
 * Starting an intent with an explicit package does not require querying
 * installed apps on Android 11+, so no manifest `<queries>` entry is needed.
 * When the package is missing or has no matching activity, `startActivity`
 * throws and the JS caller falls back to a browser URL.
 */
class ExternalSearchModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ExternalSearch")

    AsyncFunction("openUrlInApp") { url: String, packageName: String ->
      val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
        setPackage(packageName)
      }
      appContext.throwingActivity.startActivity(intent)
      true
    }

    AsyncFunction("sendTextToApp") { text: String, packageName: String ->
      val intent = Intent(Intent.ACTION_SEND).apply {
        type = "text/plain"
        putExtra(Intent.EXTRA_TEXT, text)
        setPackage(packageName)
      }
      appContext.throwingActivity.startActivity(intent)
      true
    }
  }
}
