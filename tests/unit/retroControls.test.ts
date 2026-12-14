import { CAMERA_COLLECTIONS, CAMERA_FILTERS, RETIRED_FILTER_IDS, SELECTABLE_FILTERS, cameraSettings, cameraSettingsKey, copyCameraSettings } from '../../src/domain/filters/cameraSettings';
import { NO_RETRO, RETRO_AMOUNTS, assertStampDate, hasSpatialEffects, localStampDate } from '../../src/domain/filters/retroControls';
import { aberrationOffset, applyRetroSample, frameCoverage, halationLinear, instantCoverage, instantMargins, stampInset, retroHash, sharpenLinear, softenLinear, toneEncoded, toneLinear } from '../../src/rendering/reference/retro';

test('each selectable look has one collection; new looks have distinct defaults without surprise overlays', () => {
  const ids = CAMERA_COLLECTIONS.flatMap(collection => collection.ids);
  expect(ids).toHaveLength(SELECTABLE_FILTERS.length);
  expect(new Set(ids).size).toBe(ids.length);
  for (const filter of SELECTABLE_FILTERS) expect(ids).toContain(filter.id);
  expect(SELECTABLE_FILTERS).toHaveLength(CAMERA_FILTERS.length - RETIRED_FILTER_IDS.length);
  for (const id of RETIRED_FILTER_IDS) {
    expect(ids).not.toContain(id);
    expect(cameraSettings(id).filterId).toBe(id);
  }
  for (const id of ['retro-film', 'retro-digital', 'retro-rose', 'retro-travel'] as const) {
    expect(cameraSettings(id)).toMatchObject({ dateStamp: id === 'retro-film', lightLeak: 0, dust: 0 });
  }
  expect(cameraSettings('retro-film')).toMatchObject({ grain: 0.55, halation: 0.02, softness: 0.08, dateStamp: true });
  expect(cameraSettings('retro-digital')).toMatchObject({ grain: 0.02, bloom: 0.3, sharpness: 0, softness: 0.72, digitalNoise: 0 });
});

test.each(RETRO_AMOUNTS)('%s is bounded, participates in request identity, and independently enables spatial rendering', control => {
  const base = { ...cameraSettings('scene-dawn'), ...NO_RETRO, grain: 0, bloom: 0 };
  expect(hasSpatialEffects(base)).toBe(false);
  const next = copyCameraSettings({ ...base, [control]: 0.5 });
  expect(hasSpatialEffects(next)).toBe(true);
  expect(cameraSettingsKey(next)).not.toBe(cameraSettingsKey(base));
  for (const value of [NaN, Infinity, -0.1, 1.1]) expect(() => copyCameraSettings({ ...base, [control]: value })).toThrow();
  // The original has its own fixed version; scene-dawn's is no longer the same one.
  expect(copyCameraSettings({ ...next, filterId: 'original', lookVersion: '0.1.0-draft' })).toMatchObject(NO_RETRO);
});

test('date stamp uses local calendar time including year wrap; invalid dates are rejected', () => {
  expect(localStampDate(new Date(2026, 9, 29, 0, 1))).toBe(261029);
  expect(localStampDate(new Date(2000, 0, 1))).toBe(101);
  expect(() => assertStampDate(240229)).not.toThrow();
  for (const date of [0, NaN, 261332, 260229, 260431, 1000101]) expect(() => assertStampDate(date)).toThrow();
  const base = cameraSettings('scene-dawn');
  expect(cameraSettingsKey({ ...base, dateStamp: true })).not.toBe(cameraSettingsKey(base));
  expect(copyCameraSettings({ ...cameraSettings('original'), dateStamp: true }).dateStamp).toBe(false);
});

test('neutral effects preserve color and an even field is not sharpened or given a red halo', () => {
  const rgb = [0.4, 0.5, 0.6] as const;
  expect(applyRetroSample(rgb, NO_RETRO, 500, 500, 1200, 1600, 7)).toEqual(rgb);
  expect(sharpenLinear(rgb, rgb, 1)).toEqual(rgb);
  expect(halationLinear([1, 1, 1], [1, 1, 1], 1)).toEqual([1, 1, 1]);
  const halo = halationLinear([0, 0, 0], [0.5, 0.5, 0.5], 1);
  expect(halo[0]).toBeGreaterThan(halo[1]); expect(halo[1]).toBeGreaterThan(halo[2]);
});

test('soft focus preserves flat fields and gently spreads a bright edge without overshooting', () => {
  const flat = [0.4, 0.5, 0.6] as const;
  expect(softenLinear(flat, flat, flat, flat, 1)).toEqual(flat);
  const black = [0, 0, 0] as const;
  const white = [1, 1, 1] as const;
  expect(softenLinear(white, black, black, white, 0)).toEqual(white);
  expect(softenLinear(white, black, black, white, 1)).toEqual([0.25, 0.25, 0.25]);
  const soft = softenLinear(black, white, white, black, 0.5);
  expect(soft).toEqual([0.375, 0.375, 0.375]);
  for (const amount of [NaN, -0.1, 1.1]) expect(() => softenLinear(flat, flat, flat, flat, amount)).toThrow();
});

test('vignette follows crop coordinates and a fixed light leak survives output scaling', () => {
  const rgb = [0.5, 0.5, 0.5] as const;
  const vignette = { ...NO_RETRO, vignette: 1 };
  expect(applyRetroSample(rgb, vignette, 600, 800, 1200, 1600, 7)).toEqual(rgb);
  expect(applyRetroSample(rgb, vignette, 0, 0, 1200, 1600, 7)[0]).toBeLessThan(0.5);
  const leak = { ...NO_RETRO, lightLeak: 1 };
  expect(applyRetroSample(rgb, leak, 30, 500, 1200, 1600, 7))
    .toEqual(applyRetroSample(rgb, leak, 60, 1000, 2400, 3200, 7));
  expect(retroHash(30, 50, 7, 1)).not.toBe(retroHash(30, 50, 7, 2));
});

test('aberration grows from the centre and the frame is an opaque border of up to 6% of the short side', () => {
  expect(aberrationOffset(600, 800, 1200, 1600, 1)).toEqual([0, 0]);
  expect(aberrationOffset(1200, 1600, 1200, 1600, 0)).toEqual([0, 0]);
  const [dx, dy] = aberrationOffset(1200, 1600, 1200, 1600, 1);
  expect(dx).toBeCloseTo(4.8); expect(dy).toBeCloseTo(6.4);
  expect(frameCoverage(600, 800, 1200, 1600, 0)).toBe(0);
  expect(frameCoverage(0, 800, 1200, 1600, 0)).toBe(0);
  expect(frameCoverage(10, 800, 1200, 1600, 1)).toBe(1);
  expect(frameCoverage(600, 1595, 1200, 1600, 1)).toBe(1);
  expect(frameCoverage(72, 800, 1200, 1600, 1)).toBeCloseTo(0.5);
  expect(frameCoverage(100, 800, 1200, 1600, 1)).toBe(0);
  expect(frameCoverage(40, 800, 1200, 1600, 0.5)).toBe(0);
  expect(() => frameCoverage(0, 0, 1200, 1600, 1.1)).toThrow();
  expect(() => aberrationOffset(0, 0, 0, 1600, 0.5)).toThrow();
});

test('instant paper has thin sides and top, a deep bottom, and pushes the date stamp above it', () => {
  // 1200x1600 portrait crop: margins are 60, 78 and 288 px at full strength.
  expect(instantMargins(1200, 1600, 1)).toEqual([60, 78, 288]);
  const window = [1200 - 2 * 60, 1600 - 78 - 288];
  expect(window[0]! / window[1]!).toBeCloseTo(0.875, 3);
  expect(instantCoverage(600, 800, 1200, 1600, 1)).toBe(0);
  expect(instantCoverage(30, 800, 1200, 1600, 1)).toBe(1);
  expect(instantCoverage(600, 40, 1200, 1600, 1)).toBe(1);
  expect(instantCoverage(600, 1400, 1200, 1600, 1)).toBe(1);
  expect(instantCoverage(600, 1600 - 288, 1200, 1600, 1)).toBeCloseTo(0.5);
  expect(instantCoverage(600, 1250, 1200, 1600, 1)).toBe(0);
  // Half strength halves every margin; off draws no paper at all.
  expect(instantMargins(1200, 1600, 0.5)).toEqual([30, 39, 144]);
  expect(instantCoverage(0, 0, 1200, 1600, 0)).toBe(0);
  // Landscape crops measure from the short side too, so the bottom stays the deep edge.
  expect(instantMargins(1600, 1200, 1)).toEqual([60, 78, 288]);
  expect(stampInset(1200, 1600, 0, 0)).toEqual([0, 0]);
  expect(stampInset(1200, 1600, 1, 0)).toEqual([72, 72]);
  expect(stampInset(1200, 1600, 1, 1)).toEqual([72, 288]);
  expect(() => instantCoverage(0, 0, 1200, 1600, 1.1)).toThrow();
  expect(() => instantMargins(0, 1600, 0.5)).toThrow();
});

test('tone corrections leave neutrals neutral except warmth, and are the identity at 0', () => {
  const rgb = [0.2, 0.4, 0.6] as const, grey = [0.4, 0.4, 0.4] as const;
  expect(toneLinear([...rgb], { brightness: 0, warmth: 0 })).toEqual(rgb);
  expect(toneEncoded([...rgb], { contrast: 0, saturation: 0 })).toEqual(rgb);
  const brighter = toneLinear([...grey], { brightness: 1, warmth: 0 });
  expect(brighter[0]).toBeCloseTo(0.4 * 2 ** 0.7); expect(brighter[0]).toBe(brighter[2]);
  const warm = toneLinear([...grey], { brightness: 0, warmth: 1 });
  expect(warm[0]).toBeGreaterThan(warm[1]); expect(warm[1]).toBeGreaterThan(warm[2]);
  expect(warm[0] * 0.2126 + warm[1] * 0.7152 + warm[2] * 0.0722).toBeCloseTo(0.4);
  expect(toneEncoded([...grey], { contrast: 1, saturation: 1 })[0]).toBeCloseTo(0.35);
  expect(toneEncoded([0.5, 0.5, 0.5], { contrast: -1, saturation: -1 })).toEqual([0.5, 0.5, 0.5]);
  const mono = toneEncoded([...rgb], { contrast: 0, saturation: -1 });
  expect(mono[0]).toBeCloseTo(mono[1]); expect(mono[1]).toBeCloseTo(mono[2]);
  expect(() => toneLinear([...rgb], { brightness: 1.1, warmth: 0 })).toThrow();
});
