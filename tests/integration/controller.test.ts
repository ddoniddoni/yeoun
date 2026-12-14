import { cameraSettings } from '../../src/domain/filters/cameraSettings';
import { CaptureController, type CapturePorts, type CaptureState, type Draft, type Output, type Snapshot } from '../../src/domain/capture/controller';
const draft: Draft = { sourceUri: 'file:///source.jpg', width: 4032, height: 3024, orientation: 'up', mirrored: false };
const output: Output = { uri: 'file:///filtered.jpg', width: 4032, height: 3024, bytes: 1234 };
const original: Output = { uri: 'file:///comparison-original.jpg', width: 1600, height: 1200, bytes: 456 };
function setup() {
  const states: CaptureState[] = [];
  const ports: jest.Mocked<CapturePorts> = { capture: jest.fn<Promise<Draft>, [Snapshot]>().mockResolvedValue(draft), render: jest.fn<Promise<Output>, [Draft, Snapshot]>().mockResolvedValue(output), renderOriginal: jest.fn<Promise<Output>, [Draft, Snapshot]>().mockResolvedValue(original), save: jest.fn<Promise<void>, [Output]>().mockResolvedValue(undefined), remove: jest.fn<Promise<void>, [string]>().mockResolvedValue(undefined) };
  const controller = new CaptureController(ports, state => states.push(state));
  return { controller, ports, states };
}
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(r => { resolve = r; }); return { promise, resolve }; }
const edited: Output = { ...output, uri: 'file:///filtered-1.jpg', bytes: 2222 };
test('film stamps the local capture date by default and editing tomorrow keeps that date', async () => {
  jest.useFakeTimers();
  try {
    jest.setSystemTime(new Date(2026, 9, 30, 23, 59));
    const { controller, ports } = setup();
    await controller.capture(cameraSettings('retro-film'), 'back', 91);
    const first = ports.capture.mock.calls[0]![0];
    expect(first).toMatchObject({ stampDate: 261030, settings: { dateStamp: true } });
    jest.setSystemTime(new Date(2026, 9, 31, 0, 1));
    ports.render.mockResolvedValueOnce(edited);
    expect(await controller.edit({ ...cameraSettings('retro-film'), grain: 0.4 })).toBe(true);
    expect(ports.render.mock.calls[1]![1]).toMatchObject({ stampDate: 261030, capturedAt: first.capturedAt,
      settings: { dateStamp: true, grain: 0.4 } });
  } finally { jest.useRealTimers(); }
});

test('editing rerenders the source and preserves capture metadata; save uses the accepted revision', async () => {
  const { controller, ports } = setup(); const captured = cameraSettings('retro-film');
  await controller.capture(captured, 'front', 91, 'auto', { value: 1, unit: 'ev' });
  await controller.prepareOriginal();
  const snapshot = ports.capture.mock.calls[0]![0];
  ports.render.mockResolvedValueOnce(edited);
  const settings = { ...cameraSettings('retro-digital', 0.4), dateStamp: true, dust: 0.3 };
  const apply = controller.edit(settings); settings.intensity = 1;
  expect(controller.state.output).toBe(output);
  expect(await apply).toBe(true);
  const [source, renderSnapshot, revision] = ports.render.mock.calls[1]!;
  expect(source).toBe(draft); expect(revision).toBe(1);
  expect(renderSnapshot).toMatchObject({ ...snapshot, settings: { ...settings, intensity: 0.4 } });
  expect(Object.isFrozen(renderSnapshot)).toBe(true); expect(Object.isFrozen(renderSnapshot.settings)).toBe(true);
  expect(snapshot.settings).toEqual(captured);
  expect(controller.state).toMatchObject({ phase: 'file-ready', output: edited, original, editing: false,
    outputSettings: { filterId: 'retro-digital', intensity: 0.4 } });
  expect(ports.remove.mock.calls).toEqual([[output.uri]]);
  await controller.save(); expect(ports.save).toHaveBeenCalledWith(edited);
  await controller.discard();
  expect(ports.remove.mock.calls).toEqual([[output.uri], [draft.sourceUri], [edited.uri], [original.uri]]);
  expect(ports.capture).toHaveBeenCalledTimes(1);
});
test('failed edit preserves save failure and accepted settings; retry uses a fresh revision', async () => {
  const { controller, ports } = setup(); const captured = cameraSettings('light-afternoon');
  await controller.capture(captured, 'back');
  ports.save.mockRejectedValueOnce(new Error('denied')); await controller.save();
  ports.render.mockRejectedValueOnce(new Error('GPU'));
  expect(await controller.edit(cameraSettings('time-summer'))).toBe(false);
  expect(controller.state).toMatchObject({ phase: 'failed', output, outputSettings: captured, editing: false });
  expect(controller.state.editError).toBeDefined(); expect(controller.state.message).toContain('denied');
  expect(ports.remove).not.toHaveBeenCalled();
  ports.render.mockResolvedValueOnce({ ...edited, uri: 'file:///filtered-2.jpg' });
  expect(await controller.edit(cameraSettings('time-summer'))).toBe(true);
  expect(ports.render.mock.calls[2]![2]).toBe(2);
  expect(controller.state).toMatchObject({ phase: 'file-ready', outputSettings: cameraSettings('time-summer') });
  expect(controller.state.message).toBeUndefined(); expect(controller.state.editError).toBeUndefined();
});
test('editing serializes repeated apply, original preparation, save and discard', async () => {
  const { controller, ports } = setup(); await controller.capture(cameraSettings('scene-dawn'), 'back');
  const pending = deferred<Output>(); ports.render.mockReturnValueOnce(pending.promise);
  const apply = controller.edit(cameraSettings('retro-rose'));
  expect(await controller.edit(cameraSettings('retro-travel'))).toBe(false);
  await controller.prepareOriginal(); await controller.save(); await controller.discard();
  expect(controller.state).toMatchObject({ output, editing: true });
  expect(ports.renderOriginal).not.toHaveBeenCalled(); expect(ports.save).not.toHaveBeenCalled(); expect(ports.remove).not.toHaveBeenCalled();
  pending.resolve(edited); expect(await apply).toBe(true);
  await controller.save(); expect(ports.save).toHaveBeenCalledWith(edited);
});
test('background drops only a late edit, leaving the accepted photo saveable', async () => {
  const { controller, ports } = setup(); const settings = cameraSettings('scene-dawn');
  await controller.capture(settings, 'back'); await controller.prepareOriginal();
  const pending = deferred<Output>(); ports.render.mockReturnValueOnce(pending.promise);
  const apply = controller.edit(cameraSettings('retro-rose')); controller.interrupt();
  pending.resolve(edited); expect(await apply).toBe(false);
  expect(controller.state).toMatchObject({ phase: 'file-ready', output, original, outputSettings: settings, editing: false });
  expect(ports.remove.mock.calls).toEqual([[edited.uri]]);
  await controller.save(); expect(ports.save).toHaveBeenCalledWith(output);
});
test('closing during an edit waits for the late output then releases all files without publishing', async () => {
  const { controller, ports, states } = setup(); await controller.capture(cameraSettings('scene-dawn'), 'back');
  await controller.prepareOriginal();
  const pending = deferred<Output>(); ports.render.mockReturnValueOnce(pending.promise);
  const apply = controller.edit(cameraSettings('retro-film')); const count = states.length;
  controller.close(); pending.resolve(edited); expect(await apply).toBe(false);
  expect(states).toHaveLength(count);
  expect(ports.remove.mock.calls).toEqual([[edited.uri], [draft.sourceUri], [output.uri], [original.uri]]);
});
test('close after accepting an edit still owns and removes the new output', async () => {
  const { controller, ports, states } = setup(); await controller.capture(cameraSettings('scene-dawn'), 'back');
  const cleanup = deferred<void>(); ports.remove.mockReturnValueOnce(cleanup.promise);
  ports.render.mockResolvedValueOnce(edited);
  const apply = controller.edit(cameraSettings('retro-film')); await Promise.resolve();
  expect(controller.state).toMatchObject({ output: edited, editing: true });
  const count = states.length; controller.close(); cleanup.resolve(); await apply;
  expect(states).toHaveLength(count);
  expect(ports.remove.mock.calls).toEqual([[output.uri], [draft.sourceUri], [edited.uri]]);
});
test('original captures can become filtered; subsequent original edits keep comparison cached but do not regenerate it', async () => {
  const { controller, ports } = setup(); await controller.capture(cameraSettings('original'), 'back');
  ports.render.mockResolvedValueOnce(edited); await controller.edit(cameraSettings('retro-film'));
  await controller.prepareOriginal(); expect(ports.renderOriginal).toHaveBeenCalledTimes(1);
  const next = { ...edited, uri: 'file:///filtered-2.jpg' };
  ports.render.mockResolvedValueOnce(next); await controller.edit(cameraSettings('original'));
  await controller.prepareOriginal(); expect(ports.renderOriginal).toHaveBeenCalledTimes(1);
  expect(controller.state).toMatchObject({ output: next, outputSettings: cameraSettings('original'), original });
  expect(ports.remove.mock.calls).toEqual([[output.uri], [edited.uri]]);
});
test('unchanged and invalid settings do not render; saved results cannot be edited', async () => {
  const { controller, ports } = setup(); const settings = cameraSettings('retro-film');
  expect(await controller.edit(settings)).toBe(false);
  await controller.capture(settings, 'back');
  expect(await controller.edit(settings)).toBe(true);
  expect(await controller.edit({ ...settings, intensity: NaN })).toBe(false);
  expect(controller.state).toMatchObject({ output, outputSettings: settings, editing: false });
  await controller.save(); expect(await controller.edit(cameraSettings('retro-digital'))).toBe(false);
  expect(controller.state.phase).toBe('saved'); expect(ports.render).toHaveBeenCalledTimes(1);
});
test('comparison is lazy, cached, and never becomes the gallery output', async () => {
  const { controller, ports } = setup();
  await controller.capture({ ...cameraSettings('retro-film'), dateStamp: true, dust: 0.5 }, 'front');
  expect(ports.renderOriginal).not.toHaveBeenCalled();
  await controller.prepareOriginal(); await controller.prepareOriginal();
  expect(ports.renderOriginal).toHaveBeenCalledTimes(1);
  expect(ports.renderOriginal).toHaveBeenCalledWith(draft, ports.capture.mock.calls[0]![0]);
  expect(controller.state).toMatchObject({ phase: 'file-ready', output, original });
  await controller.save();
  expect(ports.save).toHaveBeenCalledWith(output);
  expect(controller.state).toMatchObject({ phase: 'saved', output, original });
  await controller.discard();
  expect(ports.remove.mock.calls).toEqual([[draft.sourceUri], [output.uri], [original.uri]]);
  expect(controller.state).toEqual({ phase: 'idle' });
});
test('comparison preparation serializes save, discard and repeated taps', async () => {
  const { controller, ports } = setup();
  await controller.capture(cameraSettings('time-summer'), 'back');
  const pending = deferred<Output>(); ports.renderOriginal.mockReturnValueOnce(pending.promise);
  const prepare = controller.prepareOriginal();
  await controller.prepareOriginal(); await controller.save(); await controller.discard();
  expect(controller.state).toMatchObject({ preparingOriginal: true, output });
  expect(ports.renderOriginal).toHaveBeenCalledTimes(1);
  expect(ports.remove).not.toHaveBeenCalled(); expect(ports.save).not.toHaveBeenCalled();
  pending.resolve(original); await prepare; await controller.save();
  expect(ports.save).toHaveBeenCalledWith(output);
});
test('comparison failure retains saved state and supports retry without recapture', async () => {
  const { controller, ports } = setup();
  await controller.capture(cameraSettings('retro-digital'), 'back'); await controller.save();
  ports.renderOriginal.mockRejectedValueOnce(new Error('allocation'));
  await controller.prepareOriginal();
  expect(controller.state).toMatchObject({ phase: 'saved', output, preparingOriginal: false });
  expect(controller.state.originalError).toBeDefined();
  await controller.prepareOriginal();
  expect(controller.state).toMatchObject({ phase: 'saved', original });
  expect(controller.state.originalError).toBeUndefined();
  expect(ports.capture).toHaveBeenCalledTimes(1); expect(ports.render).toHaveBeenCalledTimes(1);
});
test('background discards a late comparison but retains the source and filtered export for retry', async () => {
  const { controller, ports } = setup();
  await controller.capture(cameraSettings('scene-dawn'), 'front');
  const pending = deferred<Output>(); ports.renderOriginal.mockReturnValueOnce(pending.promise);
  const prepare = controller.prepareOriginal(); controller.interrupt(); pending.resolve(original); await prepare;
  expect(ports.remove.mock.calls).toEqual([[original.uri]]);
  expect(controller.state).toMatchObject({ phase: 'file-ready', output, preparingOriginal: false });
  expect(controller.state.original).toBeUndefined();
  await controller.prepareOriginal(); expect(controller.state.original).toBe(original);
});
test('unmount waits for comparison rendering before deleting all owned files, without publishing', async () => {
  const { controller, ports, states } = setup();
  await controller.capture(cameraSettings('scene-dawn'), 'front');
  const pending = deferred<Output>(); ports.renderOriginal.mockReturnValueOnce(pending.promise);
  const prepare = controller.prepareOriginal(); const count = states.length;
  controller.close(); expect(ports.remove).not.toHaveBeenCalled();
  pending.resolve(original); await prepare;
  expect(states).toHaveLength(count);
  expect(ports.remove.mock.calls).toEqual([[original.uri], [draft.sourceUri], [output.uri]]);
});
test.each(['original', 'zero'] as const)('already unstyled %s output does not allocate a comparison', async mode => {
  const { controller, ports } = setup();
  await controller.capture(mode === 'original' ? cameraSettings('original') : cameraSettings('retro-film', 0), 'back');
  await controller.prepareOriginal(); expect(ports.renderOriginal).not.toHaveBeenCalled();
  await controller.save(); expect(ports.save).toHaveBeenCalledWith(output);
});
test('initial state is idle; export does not report gallery success', async () => {
  const { controller, ports, states } = setup(); expect(controller.state.phase).toBe('idle');
  await controller.capture(cameraSettings('light-afternoon'), 'back');
  expect(states.map(s => s.phase)).toEqual(['capturing', 'rendering', 'file-ready']);
  expect(ports.save).not.toHaveBeenCalled();
  const snapshot = ports.capture.mock.calls[0]![0];
  expect(ports.render.mock.calls[0]![1]).toBe(snapshot); expect(Object.isFrozen(snapshot.settings)).toBe(true);
});
test('rapid capture taps do not queue extra photos', async () => {
  const { controller, ports } = setup(); const pending = deferred<Draft>(); ports.capture.mockReturnValueOnce(pending.promise);
  const first = controller.capture(cameraSettings('light-afternoon'), 'back'); await controller.capture(cameraSettings('original'), 'front');
  expect(ports.capture).toHaveBeenCalledTimes(1); pending.resolve(draft); await first;
});
test('saved appears only after gallery resolves, duplicate saves are ignored', async () => {
  const { controller, ports } = setup(); await controller.capture(cameraSettings('light-afternoon'), 'back');
  const pending = deferred<void>(); ports.save.mockReturnValueOnce(pending.promise);
  const save = controller.save(); await controller.save(); expect(controller.state.phase).toBe('saving-gallery');
  pending.resolve(); await save; await controller.save(); expect(controller.state.phase).toBe('saved'); expect(ports.save).toHaveBeenCalledTimes(1);
});
test('permission/save failure retains same output for retry without recapture', async () => {
  const { controller, ports } = setup(); await controller.capture(cameraSettings('light-afternoon'), 'back'); ports.save.mockRejectedValueOnce(new Error('denied'));
  await controller.save(); expect(controller.state.phase).toBe('failed'); expect(controller.state.output).toBe(output);
  await controller.save(); expect(controller.state.phase).toBe('saved'); expect(ports.capture).toHaveBeenCalledTimes(1);
});
test('render failure retains source and retries same snapshot', async () => {
  const { controller, ports } = setup(); ports.render.mockRejectedValueOnce(new Error('GPU allocation'));
  await controller.capture(cameraSettings('original'), 'back'); expect(controller.state.phase).toBe('failed');
  await controller.retryRender(); expect(controller.state.phase).toBe('file-ready'); expect(ports.capture).toHaveBeenCalledTimes(1);
  expect(ports.render.mock.calls[1]![1]).toBe(ports.render.mock.calls[0]![1]);
});
test('background during capture waits for native result then releases source', async () => {
  const { controller, ports } = setup(); const pending = deferred<Draft>(); ports.capture.mockReturnValueOnce(pending.promise);
  const capture = controller.capture(cameraSettings('light-afternoon'), 'back'); controller.interrupt(); pending.resolve(draft); await capture;
  expect(ports.render).not.toHaveBeenCalled(); expect(ports.remove).toHaveBeenCalledWith(draft.sourceUri); expect(controller.state.phase).toBe('cancelled');
});
test('background during rendering removes both files', async () => {
  const { controller, ports } = setup(); const pending = deferred<Output>(); ports.render.mockReturnValueOnce(pending.promise);
  const capture = controller.capture(cameraSettings('light-afternoon'), 'back'); await Promise.resolve(); controller.interrupt(); pending.resolve(output); await capture;
  expect(ports.remove.mock.calls).toEqual([[draft.sourceUri], [output.uri]]); expect(controller.state.phase).toBe('cancelled');
});
test('unmount does not publish stale results and does release resources', async () => {
  const { controller, ports, states } = setup(); const pending = deferred<Draft>(); ports.capture.mockReturnValueOnce(pending.promise);
  const capture = controller.capture(cameraSettings('light-afternoon'), 'back'); controller.close(); pending.resolve(draft); await capture;
  expect(states.map(s => s.phase)).toEqual(['capturing']); expect(ports.remove).toHaveBeenCalledWith(draft.sourceUri);
});
test('30 sequential jobs release session files, no false or duplicate gallery calls', async () => {
  const { controller, ports } = setup();
  for (let i = 0; i < 30; i++) { await controller.capture(cameraSettings('light-afternoon'), 'back'); await controller.save(); await controller.discard(); }
  expect(ports.capture).toHaveBeenCalledTimes(30); expect(ports.save).toHaveBeenCalledTimes(30); expect(ports.remove).toHaveBeenCalledTimes(60);
});
test('camera permission/capture rejection does not advertise a nonexistent retry draft', async () => {
  const { controller, ports } = setup(); ports.capture.mockRejectedValueOnce(new Error('camera unavailable'));
  await controller.capture(cameraSettings('light-afternoon'), 'back');
  expect(controller.state).toMatchObject({ phase: 'failed', canRetryRender: false });
  expect(ports.render).not.toHaveBeenCalled();
  await controller.discard(); await controller.capture(cameraSettings('original'), 'front'); expect(controller.state.phase).toBe('file-ready');
});

test('captures a detached versioned filter snapshot and retains it through render retry', async () => {
  const { controller, ports } = setup();
  const settings = { ...cameraSettings('scene-dawn', 0.3) };
  ports.render.mockRejectedValueOnce(new Error('shader'));
  const capture = controller.capture(settings, 'front');
  settings.intensity = 1;
  settings.filterId = 'time-summer';
  await capture;
  await controller.retryRender();
  const snapshot = ports.capture.mock.calls[0]![0];
  expect(snapshot.settings).toEqual(cameraSettings('scene-dawn', 0.3));
  expect(snapshot.settings).not.toBe(settings);
  expect(ports.render.mock.calls[1]![1]).toBe(snapshot);
});

test('invalid settings fail before capture and do not leave the controller busy', async () => {
  const { controller, ports } = setup();
  await controller.capture({ ...cameraSettings('light-afternoon'), intensity: NaN }, 'back');
  expect(controller.state.phase).toBe('failed');
  expect(ports.capture).not.toHaveBeenCalled();
  await controller.capture(cameraSettings('original'), 'back');
  expect(controller.state.phase).toBe('file-ready');
});

test('preview seed and texture settings survive capture and retry; later shots accept a new seed', async () => {
  const { controller, ports } = setup();
  const settings = { ...cameraSettings('time-summer'), grain: 0.7, bloom: 0.4 };
  ports.render.mockRejectedValueOnce(new Error('GPU'));
  const capture = controller.capture(settings, 'back', 91);
  settings.grain = 0; settings.bloom = 0;
  await capture; await controller.retryRender();
  expect(ports.render.mock.calls[0]![1]).toBe(ports.render.mock.calls[1]![1]);
  expect(ports.render.mock.calls[1]![1]).toMatchObject({ grainSeed: 91, settings: { grain: 0.7, bloom: 0.4 } });
  await controller.discard(); await controller.capture(settings, 'back', 92);
  expect(ports.capture.mock.calls[1]![0].grainSeed).toBe(92);
});

test('invalid seed fails before native capture and releases the busy state', async () => {
  const { controller, ports } = setup();
  await controller.capture(cameraSettings('time-summer'), 'back', NaN);
  expect(ports.capture).not.toHaveBeenCalled();
  await controller.capture(cameraSettings('time-summer'), 'back', 0);
  expect(controller.state.phase).toBe('file-ready');
});

test('flash choice is frozen at capture and render retry never recaptures or refires flash', async () => {
  const { controller, ports } = setup();
  ports.render.mockRejectedValueOnce(new Error('GPU'));
  await controller.capture(cameraSettings('time-summer'), 'back', 91, 'auto');
  const snapshot = ports.capture.mock.calls[0]![0];
  expect(snapshot.flashMode).toBe('auto');
  expect(Object.isFrozen(snapshot)).toBe(true);
  await controller.capture(cameraSettings('original'), 'front', 92, 'off');
  await controller.retryRender();
  expect(ports.capture).toHaveBeenCalledTimes(1);
  expect(ports.render.mock.calls[1]![1]).toBe(snapshot);
  await controller.discard();
  await controller.capture(cameraSettings('original'), 'front', 92);
  expect(ports.capture.mock.calls[1]![0].flashMode).toBe('off');
});

test('native flash failure retains no draft and never retries automatically with flash off', async () => {
  const { controller, ports } = setup();
  ports.capture.mockRejectedValueOnce(new Error('flash unavailable'));
  await controller.capture(cameraSettings('original'), 'back', 91, 'on');
  expect(controller.state).toMatchObject({ phase: 'failed', canRetryRender: false });
  expect(ports.capture).toHaveBeenCalledTimes(1);
  expect(ports.render).not.toHaveBeenCalled();
  await controller.retryRender();
  expect(ports.capture).toHaveBeenCalledTimes(1);
});

test('native exposure reading is copied with its unit and preserved on render retry', async () => {
  const { controller, ports } = setup();
  const exposure = { value: 2, unit: 'step' as const };
  ports.render.mockRejectedValueOnce(new Error('GPU'));
  const capture = controller.capture(cameraSettings('original'), 'back', 91, 'off', exposure);
  exposure.value = -2;
  await capture; await controller.retryRender();
  const snapshot = ports.capture.mock.calls[0]![0];
  expect(snapshot.sourceExposure).toEqual({ value: 2, unit: 'step' });
  expect(Object.isFrozen(snapshot.sourceExposure)).toBe(true);
  expect(ports.render.mock.calls[1]![1]).toBe(snapshot);
  expect(ports.capture).toHaveBeenCalledTimes(1);
});

test('date and retro settings are frozen before capture and survive a retry on the next day', async () => {
  jest.useFakeTimers();
  try {
    jest.setSystemTime(new Date(2026, 9, 29, 23, 59));
    const { controller, ports } = setup();
    const settings = { ...cameraSettings('retro-digital'), dateStamp: true, dust: 0.2, lightLeak: 0.3 };
    ports.render.mockRejectedValueOnce(new Error('GPU'));
    const capture = controller.capture(settings, 'back', 91);
    settings.dateStamp = false; settings.dust = 0; settings.softness = 0;
    await capture;
    jest.setSystemTime(new Date(2026, 9, 30, 0, 1));
    await controller.retryRender();
    const first = ports.capture.mock.calls[0]![0];
    expect(first).toMatchObject({ stampDate: 261029, grainSeed: 91,
      settings: { dateStamp: true, dust: 0.2, lightLeak: 0.3, sharpness: 0, softness: 0.72 } });
    expect(ports.render.mock.calls[1]![1]).toBe(first);
  } finally { jest.useRealTimers(); }
});

describe('double exposure', () => {
  const first: Draft = { ...draft, sourceUri: 'file:///a/source.jpg' };
  const second: Draft = { ...draft, sourceUri: 'file:///b/source.jpg', orientation: 'left' };
  const blended: Draft = { sourceUri: 'file:///b/double-exposure.jpg', width: 4032, height: 3024, orientation: 'up', mirrored: false };
  const ghost: Output = { ...original, uri: 'file:///a/comparison-original.jpg' };
  function doubleSetup() {
    const context = setup();
    context.ports.combine = jest.fn<Promise<Draft>, [readonly Draft[], Snapshot]>().mockResolvedValue(blended);
    context.ports.capture.mockResolvedValueOnce(first).mockResolvedValueOnce(second);
    context.ports.renderOriginal.mockResolvedValueOnce(ghost);
    return context;
  }

  test('the first shot is held with an unfiltered guide; the camera stays idle and nothing is rendered or saved', async () => {
    const { controller, ports, states } = doubleSetup();
    await controller.holdShot(cameraSettings('retro-film'), 'back', 5);
    expect(controller.state).toEqual({ phase: 'idle', exposure: ghost, heldShots: [ghost] });
    expect(states.map(state => state.phase)).toEqual(['capturing', 'idle']);
    expect(ports.renderOriginal).toHaveBeenCalledWith(first, expect.objectContaining({ grainSeed: 5 }));
    expect(ports.render).not.toHaveBeenCalled(); expect(ports.save).not.toHaveBeenCalled();
    // A second first-shot request is ignored while one is held.
    await controller.holdShot(cameraSettings('retro-film'), 'back', 5);
    expect(ports.capture).toHaveBeenCalledTimes(1);
  });

  test('the second shot blends onto the first, and only the blend is filtered, kept and cleaned up', async () => {
    const { controller, ports } = doubleSetup();
    await controller.holdShot(cameraSettings('retro-film'), 'back', 5);
    await controller.capture(cameraSettings('scene-noir'), 'front', 9);
    const snapshot = ports.capture.mock.calls[1]![0];
    expect(ports.combine).toHaveBeenCalledWith([first, second], snapshot);
    expect(ports.render).toHaveBeenCalledWith(blended, snapshot, undefined);
    expect(snapshot).toMatchObject({ position: 'front', grainSeed: 9, settings: { filterId: 'scene-noir' } });
    expect(ports.remove.mock.calls.map(([uri]) => uri).sort()).toEqual([first.sourceUri, second.sourceUri, ghost.uri].sort());
    expect(controller.state).toMatchObject({ phase: 'file-ready', output });
    expect(controller.state.exposure).toBeUndefined();
    ports.remove.mockClear();
    await controller.discard();
    expect(ports.remove.mock.calls).toEqual([[blended.sourceUri], [output.uri]]);
  });

  test('releasing or discarding the held shot removes it; a blend failure removes both shots', async () => {
    const released = doubleSetup();
    await released.controller.holdShot(cameraSettings('retro-film'), 'back');
    await released.controller.releaseExposure();
    expect(released.controller.state).toEqual({ phase: 'idle' });
    expect(released.ports.remove.mock.calls.map(([uri]) => uri).sort()).toEqual([first.sourceUri, ghost.uri].sort());

    const failed = doubleSetup();
    jest.mocked(failed.ports.combine!).mockRejectedValueOnce(new Error('GPU'));
    await failed.controller.holdShot(cameraSettings('retro-film'), 'back');
    await failed.controller.capture(cameraSettings('retro-film'), 'back');
    expect(failed.controller.state).toMatchObject({ phase: 'failed' }); expect(failed.controller.state.canRetryRender).toBeFalsy();
    expect(failed.controller.state.exposure).toBeUndefined();
    expect(failed.ports.render).not.toHaveBeenCalled();
    expect(failed.ports.remove.mock.calls.map(([uri]) => uri).sort()).toEqual([first.sourceUri, second.sourceUri, ghost.uri].sort());
  });

  test('an interrupted first shot keeps nothing, and without a blend port double exposure is unavailable', async () => {
    const { controller, ports } = doubleSetup();
    const shot = deferred<Draft>();
    ports.capture.mockReset().mockReturnValueOnce(shot.promise);
    const pending = controller.holdShot(cameraSettings('retro-film'), 'back');
    controller.interrupt(); shot.resolve(first); await pending;
    expect(controller.state).toEqual({ phase: 'cancelled' });
    expect(ports.renderOriginal).not.toHaveBeenCalled();
    expect(ports.remove).toHaveBeenCalledWith(first.sourceUri);

    const plain = setup();
    await plain.controller.holdShot(cameraSettings('retro-film'), 'back');
    expect(plain.ports.capture).not.toHaveBeenCalled();
    expect(plain.controller.state).toEqual({ phase: 'idle' });
  });

  test('a failed first shot reports on the camera without leaving a held photo', async () => {
    const { controller, ports } = doubleSetup();
    ports.renderOriginal.mockReset().mockRejectedValueOnce(new Error('GPU'));
    await controller.holdShot(cameraSettings('retro-film'), 'back');
    expect(controller.state).toMatchObject({ phase: 'idle', message: expect.stringContaining('첫 번째 컷') });
    expect(controller.state.exposure).toBeUndefined();
    expect(ports.remove).toHaveBeenCalledWith(first.sourceUri);
  });
});

test('a square shot records its aspect; 3:4 shots and double-exposure guides do not', async () => {
  const { controller, ports } = setup();
  await controller.capture(cameraSettings('retro-film'), 'back', 3, 'off', undefined, '1:1');
  expect(ports.capture.mock.calls[0]![0]).toMatchObject({ aspect: '1:1' });
  expect(ports.render.mock.calls[0]![1]).toMatchObject({ aspect: '1:1' });
  // Editing keeps the aspect: only the look changes.
  ports.render.mockResolvedValueOnce(edited);
  await controller.edit(cameraSettings('scene-noir'));
  expect(ports.render.mock.calls[1]![1]).toMatchObject({ aspect: '1:1', settings: { filterId: 'scene-noir' } });
  await controller.discard();
  await controller.capture(cameraSettings('retro-film'), 'back', 3);
  expect(ports.capture.mock.calls[1]![0]).not.toHaveProperty('aspect');
});

test('a half-frame pair holds the first shot and joins it with the second; the joined source carries the half aspect', async () => {
  const context = setup();
  const first: Draft = { ...draft, sourceUri: 'file:///a/source.jpg' };
  const second: Draft = { ...draft, sourceUri: 'file:///b/source.jpg' };
  const joined: Draft = { sourceUri: 'file:///b/half-frame.jpg', width: 3070, height: 2015, orientation: 'up', mirrored: false };
  context.ports.combine = jest.fn<Promise<Draft>, [readonly Draft[], Snapshot]>().mockResolvedValue(joined);
  context.ports.capture.mockResolvedValueOnce(first).mockResolvedValueOnce(second);
  const { controller, ports } = context;
  await controller.holdShot(cameraSettings('retro-film'), 'back', 4);
  expect(controller.state.exposure).toBeDefined();
  await controller.capture(cameraSettings('retro-film'), 'back', 4, 'off', undefined, 'half');
  const snapshot = ports.capture.mock.calls[1]![0];
  expect(snapshot).toMatchObject({ aspect: 'half' });
  expect(ports.combine).toHaveBeenCalledWith([first, second], snapshot);
  expect(ports.render).toHaveBeenCalledWith(joined, snapshot, undefined);
});

test('a strip holds three shots, joins all four in order and owns every working file', async () => {
  const context = setup();
  const shots = [1, 2, 3, 4].map(n => ({ ...draft, sourceUri: `file:///${n}/source.jpg` }) as Draft);
  const ghosts = [1, 2, 3].map(n => ({ ...original, uri: `file:///${n}/comparison-original.jpg` }) as Output);
  const joined: Draft = { sourceUri: 'file:///4/photo-strip.jpg', width: 1728, height: 6942, orientation: 'up', mirrored: false };
  context.ports.combine = jest.fn<Promise<Draft>, [readonly Draft[], Snapshot]>().mockResolvedValue(joined);
  for (const shot of shots) context.ports.capture.mockResolvedValueOnce(shot);
  for (const ghost of ghosts) context.ports.renderOriginal.mockResolvedValueOnce(ghost);
  const { controller, ports } = context;
  for (let n = 0; n < 3; n++) await controller.holdShot(cameraSettings('retro-film'), 'front', 4, 'off', undefined, 4);
  expect(controller.state.heldShots).toEqual(ghosts);
  expect(controller.state.exposure).toBe(ghosts[2]);
  // A fourth hold would leave nothing to join: ignored.
  await controller.holdShot(cameraSettings('retro-film'), 'front', 4, 'off', undefined, 4);
  expect(ports.capture).toHaveBeenCalledTimes(3);
  await controller.capture(cameraSettings('scene-noir'), 'front', 9, 'off', undefined, 'strip');
  const snapshot = ports.capture.mock.calls[3]![0];
  expect(snapshot).toMatchObject({ aspect: 'strip', settings: { filterId: 'scene-noir' } });
  expect(ports.combine).toHaveBeenCalledWith(shots, snapshot);
  expect(ports.render).toHaveBeenCalledWith(joined, snapshot, undefined);
  expect(ports.remove.mock.calls.map(([uri]) => uri).sort()).toEqual([...shots.map(shot => shot.sourceUri), ...ghosts.map(ghost => ghost.uri)].sort());
  expect(controller.state.heldShots).toBeUndefined();
});

test('releasing a strip part-way removes every held shot; a failed join removes all four', async () => {
  const shots = [1, 2, 3, 4].map(n => ({ ...draft, sourceUri: `file:///${n}/source.jpg` }) as Draft);
  const ghosts = [1, 2, 3].map(n => ({ ...original, uri: `file:///${n}/comparison-original.jpg` }) as Output);
  const strip = () => {
    const context = setup();
    context.ports.combine = jest.fn<Promise<Draft>, [readonly Draft[], Snapshot]>().mockRejectedValue(new Error('GPU'));
    for (const shot of shots) context.ports.capture.mockResolvedValueOnce(shot);
    for (const ghost of ghosts) context.ports.renderOriginal.mockResolvedValueOnce(ghost);
    return context;
  };
  const released = strip();
  await released.controller.holdShot(cameraSettings('retro-film'), 'back', 1, 'off', undefined, 4);
  await released.controller.holdShot(cameraSettings('retro-film'), 'back', 1, 'off', undefined, 4);
  await released.controller.releaseExposure();
  expect(released.controller.state).toEqual({ phase: 'idle' });
  expect(released.ports.remove.mock.calls.map(([uri]) => uri).sort())
    .toEqual([shots[0]!.sourceUri, shots[1]!.sourceUri, ghosts[0]!.uri, ghosts[1]!.uri].sort());

  const failed = strip();
  for (let n = 0; n < 3; n++) await failed.controller.holdShot(cameraSettings('retro-film'), 'back', 1, 'off', undefined, 4);
  await failed.controller.capture(cameraSettings('retro-film'), 'back', 1, 'off', undefined, 'strip');
  expect(failed.controller.state).toMatchObject({ phase: 'failed', message: expect.stringContaining('합치지 못했어요') });
  expect(failed.ports.render).not.toHaveBeenCalled();
  expect(failed.ports.remove.mock.calls.map(([uri]) => uri).sort())
    .toEqual([...shots.map(shot => shot.sourceUri), ...ghosts.map(ghost => ghost.uri)].sort());
});

describe('film roll capture', () => {
  test('the filtered shot goes to the roll, every working file is removed and no result opens', async () => {
    const { controller, ports, states } = setup();
    const keep = jest.fn<Promise<void>, [Output, Snapshot]>().mockResolvedValue(undefined);
    expect(await controller.captureToRoll(cameraSettings('retro-film'), 'back', 4, 'off', undefined, '1:1', keep)).toBe(true);
    const snapshot = ports.capture.mock.calls[0]![0];
    expect(snapshot).toMatchObject({ grainSeed: 4, aspect: '1:1' });
    expect(keep).toHaveBeenCalledWith(output, snapshot);
    expect(states.map(state => state.phase)).toEqual(['capturing', 'rendering', 'idle']);
    expect(controller.state).toEqual({ phase: 'idle' });
    expect(ports.remove.mock.calls.map(([uri]) => uri).sort()).toEqual([draft.sourceUri, output.uri].sort());
    expect(ports.save).not.toHaveBeenCalled();
    // The camera is free for the next frame straight away.
    expect(await controller.captureToRoll(cameraSettings('retro-film'), 'back', 5, 'off', undefined, '3:4', keep)).toBe(true);
  });

  test('a failed keep reports on the camera and leaves nothing behind', async () => {
    const { controller, ports } = setup();
    const keep = jest.fn<Promise<void>, [Output, Snapshot]>().mockRejectedValue(new Error('ROLL_FULL'));
    expect(await controller.captureToRoll(cameraSettings('retro-film'), 'back', 4, 'off', undefined, '3:4', keep)).toBe(false);
    expect(controller.state).toMatchObject({ phase: 'idle', message: expect.stringContaining('세지 않았어요') });
    expect(ports.remove.mock.calls.map(([uri]) => uri).sort()).toEqual([draft.sourceUri, output.uri].sort());
  });

  test('backgrounding mid-render drops the shot; a double exposure blends before going on the roll', async () => {
    const interrupted = setup();
    const render = deferred<Output>(); interrupted.ports.render.mockReturnValueOnce(render.promise);
    const keep = jest.fn<Promise<void>, [Output, Snapshot]>().mockResolvedValue(undefined);
    const pending = interrupted.controller.captureToRoll(cameraSettings('retro-film'), 'back', 4, 'off', undefined, '3:4', keep);
    await Promise.resolve(); await Promise.resolve();
    interrupted.controller.interrupt(); render.resolve(output);
    expect(await pending).toBe(false);
    expect(keep).not.toHaveBeenCalled();
    expect(interrupted.controller.state).toEqual({ phase: 'cancelled' });

    const blended: Draft = { ...draft, sourceUri: 'file:///b/double-exposure.jpg' };
    const double = setup();
    double.ports.combine = jest.fn<Promise<Draft>, [readonly Draft[], Snapshot]>().mockResolvedValue(blended);
    await double.controller.holdShot(cameraSettings('retro-film'), 'back');
    expect(await double.controller.captureToRoll(cameraSettings('retro-film'), 'back', 4, 'off', undefined, '3:4', keep)).toBe(true);
    expect(double.ports.render.mock.calls[0]![0]).toBe(blended);
    expect(double.controller.state.exposure).toBeUndefined();
  });
});
