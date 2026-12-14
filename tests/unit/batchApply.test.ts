import { BATCH_LIMIT, BatchApplier, type BatchPorts, type BatchState } from '../../src/domain/batch/batchApply';
import { cameraSettings } from '../../src/domain/filters/cameraSettings';
import type { Snapshot } from '../../src/domain/capture/controller';

function setup(count: number, overrides: Partial<BatchPorts> = {}) {
  const photos = Array.from({ length: count }, (_, index) => ({ uri: `file:///cache/ImagePicker/${index}.jpg` }));
  const log: string[] = [];
  const snapshots: Snapshot[] = [];
  const ports: BatchPorts = {
    pick: jest.fn(async () => photos),
    ready: jest.fn(async () => undefined),
    active: jest.fn(() => true),
    prepare: jest.fn(async (photo, snapshot) => { snapshots.push(snapshot); log.push(`prepare ${photo.uri}`);
      return { sourceUri: `draft/${snapshot.id}/source.jpg`, width: 10, height: 10, orientation: 'up', mirrored: false }; }),
    render: jest.fn(async (_draft, snapshot) => ({ uri: `draft/${snapshot.id}/filtered.jpg`, width: 10, height: 10, bytes: 1 })),
    save: jest.fn(async output => { log.push(`save ${output.uri}`); }),
    clear: jest.fn(async id => { log.push(`clear ${id}`); }),
    release: jest.fn(async photo => { log.push(`release ${photo.uri}`); }),
    ...overrides,
  };
  let id = 0;
  const applier = new BatchApplier(ports, () => `batch-${id++}`);
  const states: BatchState[] = [];
  applier.subscribe(() => states.push(applier.getSnapshot()));
  return { applier, ports, photos, log, snapshots, states };
}

test('every photo is prepared, rendered and saved in order, then its working files and picker copy are removed', async () => {
  const { applier, ports, log, snapshots, states } = setup(3);
  await applier.run({ ...cameraSettings('retro-film'), dateStamp: true });
  expect(ports.pick).toHaveBeenCalledWith(BATCH_LIMIT);
  expect(applier.getSnapshot()).toMatchObject({ phase: 'done', total: 3, processed: 3, saved: 3, failed: 0 });
  expect(log.slice(0, 4)).toEqual(['prepare file:///cache/ImagePicker/0.jpg', 'save draft/batch-0/filtered.jpg', 'clear batch-0', 'release file:///cache/ImagePicker/0.jpg']);
  // The import date is not the capture date: no stamp. Each photo has its own grain.
  expect(snapshots.every(snapshot => snapshot.settings.dateStamp === false && snapshot.settings.filterId === 'retro-film')).toBe(true);
  expect(new Set(snapshots.map(snapshot => snapshot.id)).size).toBe(3);
  expect(ports.ready).toHaveBeenCalledTimes(3);
  // The saved count only rises after a confirmed save.
  expect(states.map(state => state.saved)).toEqual([0, 0, 1, 2, 3, 3]);
});

test('a photo that cannot be prepared or rendered is counted as failed and the rest carry on', async () => {
  const { applier, ports } = setup(4, {});
  jest.mocked(ports.prepare).mockRejectedValueOnce(new Error('IMPORT_DECODE'));
  jest.mocked(ports.render).mockRejectedValueOnce(new Error('GPU'));
  await applier.run(cameraSettings('light-afternoon'));
  expect(applier.getSnapshot()).toMatchObject({ phase: 'done', saved: 2, failed: 2, processed: 4 });
  expect(ports.clear).toHaveBeenCalledTimes(4);
  expect(ports.release).toHaveBeenCalledTimes(4);
});

test('a refused gallery permission stops the batch, says why, and releases the photos not started', async () => {
  const { applier, ports } = setup(5);
  jest.mocked(ports.save).mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('사진 저장 권한이 필요해요. 설정에서 허용한 뒤 다시 저장해 주세요.'));
  await applier.run(cameraSettings('light-afternoon'));
  expect(applier.getSnapshot()).toMatchObject({ phase: 'done', saved: 1, failed: 1, processed: 2, total: 5 });
  expect(applier.getSnapshot().message).toContain('권한');
  expect(ports.prepare).toHaveBeenCalledTimes(2);
  expect(ports.release).toHaveBeenCalledTimes(5);
  expect(new Set(jest.mocked(ports.release).mock.calls.map(([photo]) => photo.uri)).size).toBe(5);
});

test('stopping finishes the photo in progress and leaves the rest untouched', async () => {
  let applier!: BatchApplier;
  const ctx = setup(4, { save: jest.fn(async () => { if (jest.mocked(ctx.ports.save).mock.calls.length === 2) applier.cancel(); }) });
  applier = ctx.applier;
  await applier.run(cameraSettings('light-afternoon'));
  expect(applier.getSnapshot()).toMatchObject({ phase: 'done', saved: 2, processed: 2, total: 4, message: '멈췄어요. 남은 사진은 그대로예요.' });
  expect(ctx.states.some(state => state.stopping)).toBe(true);
  expect(ctx.ports.prepare).toHaveBeenCalledTimes(2);
  expect(ctx.ports.release).toHaveBeenCalledTimes(4);
});

test('leaving the app stops before the next photo; GPU work never starts in the background', async () => {
  const { applier, ports } = setup(3, { active: jest.fn(() => true) });
  jest.mocked(ports.active).mockReturnValueOnce(true).mockReturnValue(false);
  await applier.run(cameraSettings('light-afternoon'));
  expect(applier.getSnapshot()).toMatchObject({ phase: 'done', saved: 1, total: 3 });
  expect(applier.getSnapshot().message).toContain('앱을 벗어나서');
  expect(ports.render).toHaveBeenCalledTimes(1);
  expect(ports.release).toHaveBeenCalledTimes(3);
});

test('a cancelled picker returns to the start, a picker error is shown, and a second run waits for the first', async () => {
  const empty = setup(0);
  await empty.applier.run(cameraSettings('light-afternoon'));
  expect(empty.applier.getSnapshot().phase).toBe('idle');
  const broken = setup(1, { pick: jest.fn(async () => { throw new Error('사진 선택을 완료하지 못했어요.'); }) });
  await broken.applier.run(cameraSettings('light-afternoon'));
  expect(broken.applier.getSnapshot()).toMatchObject({ phase: 'done', saved: 0, message: '사진 선택을 완료하지 못했어요.' });
  const twice = setup(2);
  const first = twice.applier.run(cameraSettings('light-afternoon'));
  await twice.applier.run(cameraSettings('light-afternoon'));
  await first;
  expect(twice.ports.pick).toHaveBeenCalledTimes(1);
  expect(twice.applier.getSnapshot().saved).toBe(2);
});

test('more photos than the limit are never processed, and their picker copies are released', async () => {
  const { applier, ports } = setup(BATCH_LIMIT + 2);
  await applier.run(cameraSettings('light-afternoon'));
  expect(applier.getSnapshot()).toMatchObject({ total: BATCH_LIMIT, saved: BATCH_LIMIT });
  expect(ports.release).toHaveBeenCalledTimes(BATCH_LIMIT + 2);
});
