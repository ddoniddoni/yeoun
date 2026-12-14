import seed from '../../spec/filters.seed.json';
import { CAMERA_FILTERS, cameraSettings, cameraSettingsKey, copyCameraSettings } from '../../src/domain/filters/cameraSettings';
import { NO_RETRO, hasSpatialEffects } from '../../src/domain/filters/retroControls';

test('every curated seed look is selectable with matching copy, defaults and exact version', () => {
  expect(CAMERA_FILTERS.filter(filter => filter.id !== 'original').map(filter => filter.id).sort())
    .toEqual(seed.filters.map(filter => filter.id).sort());
  for (const filter of CAMERA_FILTERS) {
    if (filter.id === 'original') continue;
    const draft = seed.filters.find(item => item.id === filter.id)!;
    expect(filter).toMatchObject({ name: draft.name, caption: draft.caption });
    const settings = cameraSettings(filter.id);
    expect(settings).toMatchObject({ ...draft.defaults, lookVersion: draft.lookVersion });
    expect(copyCameraSettings(settings)).toEqual(settings);
    expect(cameraSettings(filter.id, 0).intensity).toBe(0);
  }
});

// 2026-12-14 grade revision: the previous catalog stays loadable, anything older or newer does not.
test.each([
  ['light-afternoon', '0.3.0-draft', '0.2.0-draft'],
  ['light-milk', '0.4.0-draft', '0.3.0-draft'],
  ['light-spring', '0.4.0-draft', '0.3.0-draft'],
  ['time-summer', '0.4.0-draft', '0.3.0-draft'],
  ['time-diary', '0.3.0-draft', '0.2.0-draft'],
  ['time-night', '0.3.0-draft', '0.2.0-draft'],
  ['scene-dawn', '0.2.0-draft', '0.1.0-draft'],
  ['scene-rain', '0.3.0-draft', '0.2.0-draft'],
  ['scene-ending', '0.3.0-draft', '0.2.0-draft'],
  ['retro-rose', '0.4.0-draft', '0.3.0-draft'],
  ['retro-travel', '0.5.0-draft', '0.4.0-draft'],
  ['portrait-clear', '0.4.0-draft', '0.3.0-draft'],
  ['portrait-peach', '0.3.0-draft', '0.2.0-draft'],
  ['food-table', '0.3.0-draft', '0.2.0-draft'],
  ['food-cafe', '0.4.0-draft', '0.3.0-draft'],
] as const)('pins the grade revision for %s and keeps its previous look retained', (id, version, retained) => {
  const settings = cameraSettings(id);
  expect(settings.lookVersion).toBe(version);
  expect(copyCameraSettings({ ...settings, lookVersion: retained }).lookVersion).toBe(retained);
  expect(() => copyCameraSettings({ ...settings, lookVersion: '0.9.0-draft' })).toThrow();
});

test.each([
  ['portrait-clear', '0.2.0-draft', '0.1.0-draft'],
  ['food-cafe', '0.2.0-draft', '0.1.0-draft'],
  ['retro-travel', '0.3.0-draft', '0.2.0-draft'],
] as const)('%s also keeps its first retained revision and still rejects unbundled ones', (id, retained, unbundled) => {
  const settings = cameraSettings(id);
  expect(copyCameraSettings({ ...settings, lookVersion: retained }).lookVersion).toBe(retained);
  expect(() => copyCameraSettings({ ...settings, lookVersion: unbundled })).toThrow();
});

// 2026-12-15: noir's shadows were opened after it was merged; the first revision stays loadable.
test('noir pins its opened-shadow revision and keeps the first one retained', () => {
  const settings = cameraSettings('scene-noir');
  expect(settings.lookVersion).toBe('0.2.0-draft');
  expect(copyCameraSettings({ ...settings, lookVersion: '0.1.0-draft' }).lookVersion).toBe('0.1.0-draft');
  expect(() => copyCameraSettings({ ...settings, lookVersion: '0.3.0-draft' })).toThrow();
  expect(cameraSettings('portrait-mono').lookVersion).toBe('0.1.0-draft');
});

test('original bypasses style and defaults come from the selected look while explicit zero is preserved', () => {
  expect(cameraSettings('original').intensity).toBe(0);
  expect(cameraSettings('light-afternoon').intensity).toBe(0.9);
  expect(cameraSettings('time-summer', 0).intensity).toBe(0);
  expect(cameraSettings('retro-film').intensity).toBe(1);
  expect(cameraSettings('retro-digital', 0).intensity).toBe(0);
});

test('film and digital retain their revisions and reject unsupported look versions', () => {
  for (const id of ['retro-film', 'retro-digital'] as const) {
    const settings = cameraSettings(id);
    expect(settings.lookVersion).toBe(id === 'retro-film' ? '0.6.0-draft' : '0.3.0-draft');
    const previousVersion = id === 'retro-film' ? '0.5.0-draft' : '0.2.0-draft';
    expect(() => copyCameraSettings({ ...settings, lookVersion: previousVersion })).toThrow();
    expect(() => copyCameraSettings({ ...settings, lookVersion: '0.1.0-draft' })).toThrow();
    expect(cameraSettingsKey(settings)).not.toBe(cameraSettingsKey({ ...settings, lookVersion: '0.1.0-draft' }));
  }
  const original = cameraSettings('original');
  expect(original.lookVersion).toBe('0.1.0-draft');
  expect(() => copyCameraSettings({ ...original, lookVersion: '0.2.0-draft' })).toThrow();
});

test('unsupported versions and invalid strengths cannot silently render', () => {
  const source = cameraSettings('scene-dawn');
  expect(() => copyCameraSettings({ ...source, lookVersion: 'future' })).toThrow();
  expect(() => copyCameraSettings({ ...source, rendererVersion: 'lut-camera-0.5.0' as typeof source.rendererVersion })).toThrow();
  for (const value of [NaN, Infinity, -0.1, 1.1]) {
    expect(() => copyCameraSettings({ ...source, grain: value })).toThrow();
    expect(() => copyCameraSettings({ ...source, bloom: value })).toThrow();
  }
  for (const intensity of [NaN, Infinity, -1, 2]) expect(() => copyCameraSettings({ ...source, intensity })).toThrow();
  expect(Object.isFrozen(copyCameraSettings(source))).toBe(true);
});

test('representative texture defaults come from seed, original bypasses every effect, keys include textures', () => {
  for (const id of ['light-afternoon', 'time-summer', 'scene-dawn'] as const) {
    expect(cameraSettings(id)).toMatchObject(seed.filters.find(filter => filter.id === id)!.defaults);
  }
  expect(copyCameraSettings({ ...cameraSettings('original'), grain: 1, bloom: 1 })).toMatchObject({ intensity: 0, grain: 0, bloom: 0 });
  const settings = cameraSettings('time-summer');
  expect(cameraSettingsKey({ ...settings, grain: 0 })).not.toBe(cameraSettingsKey(settings));
  expect(cameraSettingsKey({ ...settings, bloom: 0 })).not.toBe(cameraSettingsKey(settings));
});

test('settings stored before aberration, frame and instant existed read them as off; bad values still fail', () => {
  const { aberration, frame, instant, ...stored } = cameraSettings('time-summer');
  expect([aberration, frame, instant]).toEqual([0, 0, 0]);
  expect(copyCameraSettings(stored as ReturnType<typeof cameraSettings>)).toEqual(cameraSettings('time-summer'));
  // A recipe saved before instant existed keeps its frame and gains no paper.
  const framed: Record<string, unknown> = { ...cameraSettings('time-summer'), frame: 0.5 };
  delete framed.instant;
  expect(copyCameraSettings(framed as ReturnType<typeof cameraSettings>)).toMatchObject({ frame: 0.5, instant: 0 });
  for (const value of [NaN, -0.1, 1.1, null, '0.2']) {
    expect(() => copyCameraSettings({ ...stored, aberration: 0, frame: value } as unknown as ReturnType<typeof cameraSettings>)).toThrow();
    expect(() => copyCameraSettings({ ...stored, instant: value } as unknown as ReturnType<typeof cameraSettings>)).toThrow();
  }
  // An older field is never defaulted.
  const { dust, ...withoutDust } = cameraSettings('time-summer');
  expect(dust).toBeGreaterThanOrEqual(0);
  expect(() => copyCameraSettings(withoutDust as ReturnType<typeof cameraSettings>)).toThrow();
});

test('tone corrections are signed, default to untouched, and never apply to the original', () => {
  const { brightness, contrast, saturation, warmth, ...stored } = cameraSettings('time-summer');
  expect([brightness, contrast, saturation, warmth]).toEqual([0, 0, 0, 0]);
  expect(copyCameraSettings(stored as ReturnType<typeof cameraSettings>)).toEqual(cameraSettings('time-summer'));
  const tuned = copyCameraSettings({ ...cameraSettings('time-summer'), brightness: -1, warmth: 1 });
  expect(tuned).toMatchObject({ brightness: -1, warmth: 1 });
  expect(hasSpatialEffects({ ...tuned, ...NO_RETRO, grain: 0, bloom: 0 })).toBe(true);
  expect(cameraSettingsKey(tuned)).not.toBe(cameraSettingsKey(cameraSettings('time-summer')));
  for (const value of [NaN, -1.1, 1.1, null, '0.2']) {
    expect(() => copyCameraSettings({ ...stored, brightness: 0, contrast: value, saturation: 0, warmth: 0 } as unknown as ReturnType<typeof cameraSettings>)).toThrow();
  }
  expect(copyCameraSettings({ ...cameraSettings('original'), brightness: 0.5 })).toMatchObject({ brightness: 0 });
});
