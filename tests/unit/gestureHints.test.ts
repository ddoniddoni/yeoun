import { GestureHintStore, parseGestureHints, serializeGestureHints, type GestureHintRepository } from '../../src/domain/settings/gestureHints';

function setup(initial: string | null = null, failRead = false) {
  let disk = initial;
  const repository: jest.Mocked<GestureHintRepository> = {
    read: jest.fn(async () => { if (failRead) throw new Error('read'); return disk; }),
    write: jest.fn(async raw => { disk = raw; }),
  };
  return { repository, store: new GestureHintStore(repository), disk: () => disk };
}

test('the record round-trips and rejects anything else', () => {
  expect(parseGestureHints(null)).toBe(false);
  expect(parseGestureHints(serializeGestureHints(true))).toBe(true);
  for (const raw of ['{}', '{"schemaVersion":2,"seen":true}', '{"schemaVersion":1,"seen":"yes"}', 'nope']) {
    expect(() => parseGestureHints(raw)).toThrow();
  }
});

test('a first launch shows the hint once; dismissing saves it', async () => {
  const { store, repository, disk } = setup();
  expect(store.getSnapshot()).toBe('loading');
  await store.load();
  expect(store.getSnapshot()).toBe('pending');
  await store.dismiss();
  expect(store.getSnapshot()).toBe('done');
  expect(parseGestureHints(disk())).toBe(true);
  await store.dismiss();
  expect(repository.write).toHaveBeenCalledTimes(1);
});

test('a seen record or an unreadable one never shows the hint', async () => {
  const seen = setup(serializeGestureHints(true));
  await seen.store.load();
  expect(seen.store.getSnapshot()).toBe('done');
  const broken = setup(null, true);
  await broken.store.load();
  expect(broken.store.getSnapshot()).toBe('done');
  expect(broken.repository.write).not.toHaveBeenCalled();
});

test('using a gesture before the record is read ends the hint, and a failed write still ends it', async () => {
  const early = setup();
  const loading = early.store.load();
  await early.store.dismiss();
  await loading;
  expect(early.store.getSnapshot()).toBe('done');
  const failing = setup();
  failing.repository.write.mockRejectedValueOnce(new Error('disk full'));
  await failing.store.load();
  await expect(failing.store.dismiss()).resolves.toBeUndefined();
  expect(failing.store.getSnapshot()).toBe('done');
});
