import Foundation

// Film-roll photos the app keeps until the user saves or deletes them. Application Support,
// excluded from backup, separate from the recovery journal and working/shared caches.
// All operations run on Expo's module queue; no photo bytes cross the JS bridge.
enum RollFiles {
  private static func fail() -> NSError {
    NSError(domain: "YeounRoll", code: 1, userInfo: [NSLocalizedDescriptionKey: "ROLL_FILE"])
  }
  static func directory() throws -> URL {
    let manager = FileManager.default
    var url = manager.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
      .appendingPathComponent("yeoun-rolls", isDirectory: true)
    try manager.createDirectory(at: url, withIntermediateDirectories: true)
    var values = URLResourceValues(); values.isExcludedFromBackup = true
    try url.setResourceValues(values)
    return url
  }
  private static func validName(_ name: String) -> Bool {
    name.range(of: "^shot-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\\.jpg$", options: .regularExpression) != nil
  }
  private static func managed(_ name: String) throws -> URL {
    guard validName(name) else { throw fail() }
    let root = try directory().resolvingSymlinksInPath()
    let url = root.appendingPathComponent(name).resolvingSymlinksInPath()
    guard url.deletingLastPathComponent().path == root.path else { throw fail() }
    return url
  }
  /** Copy a filtered working JPEG into the roll and verify it byte for byte. */
  static func keep(_ uri: String, _ name: String) throws -> [String: Any] {
    let (bytes, sha256) = try RecoveryFiles.copy(RecoveryFiles.working(uri), managed(name))
    return ["bytes": bytes, "sha256": sha256]
  }
  /** Remove every roll photo that no stored roll refers to. */
  static func prune(_ keep: [String]) throws {
    guard keep.allSatisfy({ validName($0) }) else { throw fail() }
    for url in try FileManager.default.contentsOfDirectory(at: directory(), includingPropertiesForKeys: nil) {
      if validName(url.lastPathComponent) && !keep.contains(url.lastPathComponent) {
        try FileManager.default.removeItem(at: url)
      }
    }
  }
}
