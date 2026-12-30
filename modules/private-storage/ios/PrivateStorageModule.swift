import ExpoModulesCore
import Foundation

@ExpoModule("PrivateStorage")
public class PrivateStorageModule: Module {
  @JS
  func getPrivateDirectory() -> String {
    let fileManager = FileManager.default
    let base =
      (try? fileManager.url(
        for: .applicationSupportDirectory,
        in: .userDomainMask,
        appropriateFor: nil,
        create: true
      )) ?? fileManager.temporaryDirectory
    let directory = base.appendingPathComponent("ZestMusicPrivate", isDirectory: true)
    try? fileManager.createDirectory(at: directory, withIntermediateDirectories: true)

    var values = URLResourceValues()
    values.isExcludedFromBackup = true
    var mutableDirectory = directory
    try? mutableDirectory.setResourceValues(values)

    return directory.path
  }
}
