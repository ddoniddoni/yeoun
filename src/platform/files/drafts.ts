import { Directory, File, Paths } from 'expo-file-system';
const root = new Directory(Paths.cache, 'yeoun-m0');
export type DraftFileName = 'source.jpg' | 'filtered.jpg' | `filtered-${number}.jpg` | 'comparison-original.jpg' | 'double-exposure.jpg' | 'half-frame.jpg' | 'photo-strip.jpg';
export function draftFile(id: string, name: DraftFileName): File {
  const directory = new Directory(root, id);
  directory.create({ intermediates: true, idempotent: true });
  return new File(directory, name);
}
export async function removeFile(uri: string) {
  try { const file = new File(uri); if (file.exists) file.delete(); }
  catch { console.warn('M0 temporary file cleanup failed; clear app cache if needed.'); }
}
/** Removes one photo's working folder: its source, filtered and comparison files. */
export async function removeDraftDirectory(id: string) {
  if (!/^[\w-]+$/.test(id)) throw new Error('Invalid draft id');
  try { const directory = new Directory(root, id); if (directory.exists) directory.delete(); }
  catch { console.warn('M0 temporary folder cleanup failed; clear app cache if needed.'); }
}
// Working copies only. Persistent recovery and shared copies have independent roots.
export function clearPreviousSession() {
  if (root.exists) root.delete();
  root.create({ intermediates: true, idempotent: true });
}
