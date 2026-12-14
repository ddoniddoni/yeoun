import { cameraSettings, copyCameraSettings } from '../../src/domain/filters/cameraSettings';
import { textureSummary } from '../../src/domain/filters/effectSummary';
import { ADDED_AMOUNTS, NO_RETRO, hasSpatialEffects } from '../../src/domain/filters/retroControls';
import { NO_GRADE } from '../../src/domain/filters/colorGrade';
import { edgeBlurRadius, fisheyePoint, prismShift } from '../../src/rendering/reference/lens';
import { LENS_SKSL } from '../../src/rendering/shaders/lens';
import { SPATIAL_SKSL } from '../../src/rendering/shaders/spatial';

type Settings = ReturnType<typeof cameraSettings>;

test('the fisheye keeps corners and centre, magnifies the middle and never reads outside the frame', () => {
  const [w, h] = [3000, 4000];
  expect(fisheyePoint([0, 0], w, h, 1)).toEqual([0, 0]);
  expect(fisheyePoint([w, h], w, h, 1)).toEqual([w, h]);
  expect(fisheyePoint([w / 2, h / 2], w, h, 1)).toEqual([w / 2, h / 2]);
  // Near the centre one output pixel reads half a source pixel at full strength (2x).
  const near = fisheyePoint([w / 2 + 10, h / 2], w, h, 1);
  expect(near[0] - w / 2).toBeCloseTo(5, 2);
  let previous = -1;
  for (let x = 0; x <= w; x += 25) {
    for (const y of [0, h / 3, h / 2, h]) {
      const [sx, sy] = fisheyePoint([x, y], w, h, 1);
      expect(sx).toBeGreaterThanOrEqual(0); expect(sx).toBeLessThanOrEqual(w);
      expect(sy).toBeGreaterThanOrEqual(0); expect(sy).toBeLessThanOrEqual(h);
    }
    // Along the middle row, the read position keeps increasing: no fold-over.
    const [sx] = fisheyePoint([x, h / 2], w, h, 1);
    expect(sx).toBeGreaterThan(previous); previous = sx;
  }
  expect(fisheyePoint([100, 200], w, h, 0)).toEqual([100, 200]);
  expect(() => fisheyePoint([0, 0], w, h, 1.1)).toThrow();
});

test('the edge blur is zero in the middle and grows towards the corners; the prism shifts up-right', () => {
  expect(edgeBlurRadius([1500, 2000], 3000, 4000, 1)).toBe(0);
  expect(edgeBlurRadius([1500 + 300, 2000], 3000, 4000, 1)).toBe(0);
  expect(edgeBlurRadius([0, 0], 3000, 4000, 1)).toBeCloseTo(36, 6);
  expect(edgeBlurRadius([0, 0], 3000, 4000, 0.5)).toBeCloseTo(18, 6);
  expect(prismShift(3000, 4000, 1)).toEqual([96, -72]);
  expect(prismShift(3000, 4000, 0).map(Math.abs)).toEqual([0, 0]);
});

test('lens amounts read as off when absent, turn on the spatial pass, and keep their uniform slots after the grade', () => {
  for (const key of ['fisheye', 'edgeBlur', 'prism'] as const) expect(ADDED_AMOUNTS).toContain(key);
  const stored: Record<string, unknown> = { ...cameraSettings('retro-film') };
  delete stored.fisheye; delete stored.edgeBlur; delete stored.prism;
  expect(copyCameraSettings(stored as Settings)).toMatchObject({ fisheye: 0, edgeBlur: 0, prism: 0 });
  expect(() => copyCameraSettings({ ...cameraSettings('retro-film'), prism: 1.5 })).toThrow();
  expect(copyCameraSettings({ ...cameraSettings('original'), fisheye: 1 })).toMatchObject({ fisheye: 0 });
  const plain = { ...cameraSettings('light-afternoon'), ...NO_RETRO, ...NO_GRADE, grain: 0, bloom: 0 };
  expect(hasSpatialEffects(plain)).toBe(false);
  for (const key of ['fisheye', 'edgeBlur', 'prism'] as const) expect(hasSpatialEffects({ ...plain, [key]: 0.2 })).toBe(true);
  expect(textureSummary({ ...plain, fisheye: 0.8, prism: 0.3 })).toEqual(['어안 80', '프리즘 30']);
  const order = ['uniform float splitBalance;', 'uniform float fisheye;', 'uniform float edgeBlur;', 'uniform float prism;'].map(text => SPATIAL_SKSL.indexOf(text));
  expect(order.every((index, i) => index > 0 && (i === 0 || index > order[i - 1]!))).toBe(true);
  // Paper and stamp stay on the unbent position; only reads of the photo move.
  expect(SPATIAL_SKSL).toContain('frameMask(normalized)');
  expect(SPATIAL_SKSL).toContain('detailLook(lensXy, lensBase(lensXy, normalized))');
  expect(LENS_SKSL).toContain('0.5 * fisheye');
});
