import { parseGestureHints, type GestureHintRepository } from '../domain/settings/gestureHints';
import { withLocalDatabase } from './localDatabase';

const KEY = 'gesture-hints';
export const gestureHintRepository: GestureHintRepository = {
  read: () => withLocalDatabase(async db => {
    const row = await db.getFirstAsync<{ value_json: unknown }>('SELECT value_json FROM app_settings WHERE key = ?', KEY);
    if (!row) return null;
    if (typeof row.value_json !== 'string') throw new Error('GESTURE_HINTS_ROW');
    return row.value_json;
  }),
  async write(raw) {
    parseGestureHints(raw);
    await withLocalDatabase(db => db.withExclusiveTransactionAsync(async transaction => {
      await transaction.runAsync(`INSERT INTO app_settings (key, value_json, updated_at) VALUES (?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`, KEY, raw, new Date().toISOString());
      const row = await transaction.getFirstAsync<{ value_json: unknown }>('SELECT value_json FROM app_settings WHERE key = ?', KEY);
      if (row?.value_json !== raw) throw new Error('GESTURE_HINTS_WRITE');
    }));
  },
};
