import { cameraSettings } from '../../src/domain/filters/cameraSettings';
import type { Output, Snapshot } from '../../src/domain/capture/controller';
import { FilmRollStore, ROLL_EXPOSURES, minutesLeft, parseRoll, rollStage, type FilmRoll, type RollPorts } from '../../src/domain/roll/filmRoll';

const output: Output = { uri: 'file:///cache/yeoun-m0/a/filtered.jpg', width: 3024, height: 4032, bytes: 2048 };
const snapshot: Snapshot = { id: 'a', settings: cameraSettings('retro-film'), position: 'back',
  capturedAt: '2026-12-15T01:00:00.000Z', grainSeed: 1, flashMode: 'off', stampDate: 261215 };
const HOUR = 60 * 60 * 1000;
function setup(stored: string[] = []) {
  let now = Date.parse('2026-12-15T01:00:00.000Z'), id = 0;
  const rows = new Map<string, string>(stored.map(raw => [JSON.parse(raw).id as string, raw]));
  const files = new Set<string>(['shot-00000000-0000-4000-8000-999999999999.jpg']);
  const ports: jest.Mocked<RollPorts> = {
    list: jest.fn(async () => [...rows.values()]),
    write: jest.fn(async (roll: FilmRoll) => { rows.set(roll.id, JSON.stringify(roll)); }),
    remove: jest.fn(async (rollId: string) => { rows.delete(rollId); }),
    keep: jest.fn(async (_uri: string, name: string) => { files.add(name); return { bytes: 2048, sha256: 'b'.repeat(64) }; }),
    prune: jest.fn(async (keep: string[]) => { for (const name of [...files]) if (!keep.includes(name)) files.delete(name); }),
    id: jest.fn(() => `00000000-0000-4000-8000-${String(++id).padStart(12, '0')}`),
    now: jest.fn(() => now),
  };
  return { ports, rows, files, store: new FilmRollStore(ports, HOUR), advance: (ms: number) => { now += ms; } };
}

test('shots stay hidden on one roll; the 24th hands it in and it develops after the set time', async () => {
  const { store, ports, files, advance } = setup();
  await store.load();
  expect(files.size).toBe(0); // the stray file had no record
  for (let index = 1; index < ROLL_EXPOSURES; index++) {
    const result = await store.addShot(output, snapshot);
    expect(result).toMatchObject({ remaining: ROLL_EXPOSURES - index, sent: false });
  }
  const last = await store.addShot(output, snapshot);
  expect(last.sent).toBe(true);
  expect(store.getSnapshot().rolls).toHaveLength(1);
  const roll = store.getSnapshot().rolls[0]!;
  expect(roll.shots).toHaveLength(ROLL_EXPOSURES);
  expect(roll.shots[0]).toMatchObject({ filterId: 'retro-film', width: 3024, height: 4032, saved: false });
  expect(rollStage(roll, ports.now())).toBe('developing');
  expect(minutesLeft(roll, ports.now())).toBe(60);
  advance(HOUR - 1);
  expect(minutesLeft(roll, ports.now())).toBe(1);
  await expect(store.reveal(roll.id)).rejects.toThrow('ROLL_STAGE');
  advance(1);
  expect(rollStage(roll, ports.now())).toBe('developed');
  expect((await store.reveal(roll.id)).revealed).toBe(true);
  // The next shot starts a new roll.
  await store.addShot(output, snapshot);
  expect(store.getSnapshot().rolls).toHaveLength(2);
  expect(store.active()?.shots).toHaveLength(1);
});

test('a partly used roll can be handed in; saved marks and deletion keep files in step with records', async () => {
  const { store, files, rows } = setup();
  await store.load();
  await store.addShot(output, snapshot); await store.addShot(output, snapshot);
  const roll = store.active()!;
  const sent = await store.develop(roll.id);
  expect(sent.readyAt! - sent.sentAt!).toBe(HOUR);
  await expect(store.develop(roll.id)).rejects.toThrow('ROLL_STAGE');
  const saved = await store.markSaved(roll.id, roll.shots[1]!.name);
  expect(saved.shots.map(item => item.saved)).toEqual([false, true]);
  expect(parseRoll(rows.get(roll.id)!)).toEqual(saved);
  expect(files.size).toBe(2);
  await store.deleteRoll(roll.id);
  expect(rows.size).toBe(0); expect(files.size).toBe(0);
  expect(store.getSnapshot().rolls).toEqual([]);
});

test('a failed record write removes the copied photo and does not count the shot', async () => {
  const { store, ports, files } = setup();
  await store.load();
  ports.write.mockRejectedValueOnce(new Error('disk'));
  await expect(store.addShot(output, snapshot)).rejects.toThrow('disk');
  expect(files.size).toBe(0);
  expect(store.active()).toBeUndefined();
  ports.keep.mockResolvedValueOnce({ bytes: 1, sha256: 'b'.repeat(64) });
  await expect(store.addShot(output, snapshot)).rejects.toThrow('ROLL_SIZE');
  expect(files.size).toBe(0);
});

test('a record that fails to parse is skipped and blocks orphan cleanup, so its photos survive', async () => {
  const good = { id: '00000000-0000-4000-8000-000000000101', startedAt: 1, revealed: false, shots: [] };
  const { store, ports, files } = setup([JSON.stringify(good), JSON.stringify({ id: '00000000-0000-4000-8000-000000000102', shots: 'x' })]);
  await store.load();
  expect(store.getSnapshot()).toEqual({ phase: 'ready', rolls: [good] });
  expect(ports.prune).not.toHaveBeenCalled();
  expect(files.size).toBe(1);
  await store.addShot(output, snapshot);
  expect(ports.prune).not.toHaveBeenCalled();
});

test('parser rejects unsafe names, inconsistent stages and oversized rolls', () => {
  const shot = { name: 'shot-00000000-0000-4000-8000-000000000001.jpg', bytes: 10, sha256: 'a'.repeat(64), width: 30, height: 40,
    capturedAt: '2026-12-15T01:00:00.000Z', filterId: 'retro-film', saved: false };
  const roll = { id: '00000000-0000-4000-8000-000000000101', startedAt: 10, revealed: false, shots: [shot] };
  expect(parseRoll(JSON.stringify(roll))).toEqual(roll);
  const bad: unknown[] = [
    { ...roll, shots: [{ ...shot, name: '../shot.jpg' }] },
    { ...roll, shots: [shot, shot] },
    { ...roll, shots: Array.from({ length: 25 }, (_, index) => ({ ...shot, name: `shot-00000000-0000-4000-8000-${String(index).padStart(12, '0')}.jpg` })) },
    { ...roll, sentAt: 20 },
    { ...roll, sentAt: 20, readyAt: 19 },
    { ...roll, sentAt: 5, readyAt: 30 },
    { ...roll, revealed: true },
    { ...roll, shots: [], sentAt: 20, readyAt: 30 },
    { ...roll, shots: [{ ...shot, width: 16_001 }] },
    { ...roll, id: 'roll' },
  ];
  for (const value of bad) expect(() => parseRoll(JSON.stringify(value))).toThrow();
});

test('a store that cannot load refuses new shots', async () => {
  const { store, ports } = setup();
  ports.list.mockRejectedValueOnce(new Error('native'));
  await store.load();
  expect(store.getSnapshot()).toEqual({ phase: 'error', rolls: [] });
  await expect(store.addShot(output, snapshot)).rejects.toThrow('ROLL_NOT_READY');
  expect(ports.keep).not.toHaveBeenCalled();
});
