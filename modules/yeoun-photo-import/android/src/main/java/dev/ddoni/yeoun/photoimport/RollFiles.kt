package dev.ddoni.yeoun.photoimport

import android.content.Context
import java.io.File

// Film-roll photos the app keeps until the user saves or deletes them. noBackupFilesDir,
// separate from the recovery journal and working/shared caches. Streaming IO only.
internal class RollFiles(private val context: Context) {
  private val namePattern = Regex("^shot-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\\.jpg$")
  fun directory(): File = File(context.noBackupFilesDir, "yeoun-rolls").apply {
    require(isDirectory || mkdirs()) { "ROLL_DIRECTORY" }
  }.canonicalFile
  private fun managed(name: String): File {
    require(namePattern.matches(name)) { "ROLL_NAME" }
    val root = directory()
    return File(root, name).canonicalFile.also { require(it.parentFile == root) { "ROLL_PATH" } }
  }
  /** Copy a filtered working JPEG into the roll and verify it byte for byte. */
  fun keep(uri: String, name: String): Map<String, Any> {
    val recovery = RecoveryFiles(context)
    val (bytes, sha256) = recovery.copy(recovery.working(uri), managed(name))
    return mapOf("bytes" to bytes, "sha256" to sha256)
  }
  /** Remove every roll photo that no stored roll refers to. */
  fun prune(keep: List<String>) {
    require(keep.all { namePattern.matches(it) }) { "ROLL_NAME" }
    for (file in requireNotNull(directory().listFiles())) {
      if (namePattern.matches(file.name) && file.name !in keep) require(file.delete()) { "ROLL_DELETE" }
    }
  }
}
