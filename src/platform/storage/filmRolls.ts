import { requireOptionalNativeModule } from 'expo';
import { randomUUID } from 'expo-crypto';
import { FilmRollStore, DEVELOP_MS, type FilmRoll, type RollPorts } from '../../domain/roll/filmRoll';

interface RollModule {
  rollDirectoryAsync(): Promise<string>;
  keepRollFileAsync(uri: string, name: string): Promise<{ bytes: number; sha256: string }>;
  pruneRollFilesAsync(keep: string[]): Promise<void>;
}
function native() {
  const module = requireOptionalNativeModule<RollModule>('YeounPhotoImport');
  if (!module || typeof module.rollDirectoryAsync !== 'function') {
    throw new Error('필름 보관함을 준비하지 못했어요. 최신 앱을 설치한 뒤 다시 열어 주세요.');
  }
  return module;
}
let directory: Promise<string> | undefined;
/** iOS returns a file URL, Android a path. Both become a file:// base ending in '/'. */
function rollDirectory() {
  directory ??= native().rollDirectoryAsync().then(value => {
    const base = value.startsWith('file://') ? value : `file://${value}`;
    return base.endsWith('/') ? base : `${base}/`;
  }).catch(error => { directory = undefined; throw error; });
  return directory;
}
/** Base for display and gallery-save URIs of kept roll photos; only names the store validated are appended. */
export function rollPhotoDirectory(): Promise<string> { return rollDirectory(); }

let database: Promise<import('expo-sqlite').SQLiteDatabase> | undefined;
function db() {
  // The record lives beside its photos: neither is backed up, and both go together.
  database ??= (async () => {
    const path = await native().rollDirectoryAsync();
    const { openDatabaseAsync } = await import('expo-sqlite');
    const connection = await openDatabaseAsync('rolls.db', {}, path);
    try {
      const version = await connection.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
      if (!version || (version.user_version !== 0 && version.user_version !== 1)) throw new Error('ROLL_SCHEMA');
      await connection.execAsync('PRAGMA synchronous = FULL;');
      if (version.user_version === 0) await connection.execAsync(`BEGIN IMMEDIATE;
        CREATE TABLE IF NOT EXISTS film_roll (id TEXT PRIMARY KEY NOT NULL, payload TEXT NOT NULL);
        PRAGMA user_version = 1; COMMIT;`);
      return connection;
    } catch (error) { await connection.closeAsync(); throw error; }
  })().catch(error => { database = undefined; throw error; });
  return database;
}

const ports: RollPorts = {
  list: async () => (await (await db()).getAllAsync<{ payload: string }>('SELECT payload FROM film_roll')).map(row => row.payload),
  write: async (roll: FilmRoll) => {
    await (await db()).runAsync('INSERT INTO film_roll (id, payload) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET payload = excluded.payload',
      roll.id, JSON.stringify(roll));
  },
  remove: async id => { await (await db()).runAsync('DELETE FROM film_roll WHERE id = ?', id); },
  keep: (uri, name) => native().keepRollFileAsync(uri, name),
  prune: keep => native().pruneRollFilesAsync(keep),
  id: () => randomUUID().toLowerCase(),
  now: () => Date.now(),
};
// Development builds use a one-minute development so the reveal can be checked on a device.
export function createFilmRollStore() {
  return new FilmRollStore(ports, __DEV__ ? 60_000 : DEVELOP_MS);
}
