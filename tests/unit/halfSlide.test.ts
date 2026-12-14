import { cameraSettings, copyCameraSettings } from '../../src/domain/filters/cameraSettings';
import { textureSummary } from '../../src/domain/filters/effectSummary';
import { ADDED_AMOUNTS, NO_RETRO, hasSpatialEffects } from '../../src/domain/filters/retroControls';
import { NO_GRADE } from '../../src/domain/filters/colorGrade';
import { aspectLabel, isPairAspect } from '../../src/domain/capture/aspect';
import { HALF_FRAME_GAP, halfFrameLayout } from '../../src/rendering/reference/halfFrame';
import { spatialGeometry } from '../../src/rendering/reference/spatialGeometry';
import { MOUNT_SKSL } from '../../src/rendering/shaders/mount';
import { SPATIAL_SKSL } from '../../src/rendering/shaders/spatial';

type Settings = ReturnType<typeof cameraSettings>;

test('portrait pairs sit side by side, each frame its own 3:4 crop, within the pixel cap', () => {
  const layout = halfFrameLayout({ width: 3024, height: 4032 }, { width: 3024, height: 4032 });
  expect(layout.sideBySide).toBe(true);
  expect(layout.width * layout.height).toBeLessThanOrEqual(12_000_000);
  const [a, b] = layout.frames;
  expect(a.cell.width / a.cell.height).toBeCloseTo(3 / 4, 2);
  expect(b.cell.x).toBe(a.cell.width + layout.gap); expect(b.cell.y).toBe(0);
  expect(layout.width).toBe(a.cell.width * 2 + layout.gap); expect(layout.height).toBe(a.cell.height);
  expect(layout.gap).toBe(Math.max(1, Math.round(Math.round(HALF_FRAME_GAP * 3024) * a.factor)));
  // The source read is the whole 3:4 frame, scaled down once.
  expect(a.source.width).toBeCloseTo(a.cell.width / a.factor, 6);
  expect(Math.abs(a.source.width - 3024)).toBeLessThan(2); expect(Math.abs(a.source.height - 4032)).toBeLessThan(2);
  expect(a.source.x + a.source.width / 2).toBeCloseTo(1512, 6); expect(a.source.y + a.source.height / 2).toBeCloseTo(2016, 6);
});

test('landscape pairs stack; a small pair is not upscaled; a differently shaped second shot is centre-cropped to the cell', () => {
  const stacked = halfFrameLayout({ width: 1600, height: 1200 }, { width: 1600, height: 1200 });
  expect(stacked.sideBySide).toBe(false);
  expect([stacked.width, stacked.height]).toEqual([1600, 1200 * 2 + 36]);
  expect(stacked.frames[1].cell).toEqual({ x: 0, y: 1236, width: 1600, height: 1200 });
  expect(stacked.frames[0].factor).toBe(1);
  // A wider-than-3:4 sensor frame: its 3:4 crop is read, centred.
  const wide = halfFrameLayout({ width: 1200, height: 1600 }, { width: 1080, height: 1920 });
  const second = wide.frames[1];
  expect(second.cell).toEqual({ x: 1236, y: 0, width: 1200, height: 1600 });
  expect(second.source.x).toBeCloseTo(0, 6); expect(second.source.width).toBeCloseTo(1080, 6);
  expect(second.source.y + second.source.height / 2).toBeCloseTo(960, 6);
  expect(() => halfFrameLayout({ width: 0, height: 10 }, { width: 10, height: 10 })).toThrow();
});

test('half is a pair aspect labelled for the button; full geometry keeps the whole oriented picture', () => {
  expect(isPairAspect('half')).toBe(true); expect(isPairAspect('1:1')).toBe(false); expect(isPairAspect(undefined)).toBe(false);
  expect(aspectLabel('half')).toBe('하프'); expect(aspectLabel('3:4')).toBe('3:4');
  // A side-by-side pair is wider than 4:3; the camera crop would cut it, full framing keeps it.
  expect(spatialGeometry(3070, 2015, [1, 0, 0, 1, 0, 0])).toMatchObject({ width: 2686, height: 2015 });
  const full = spatialGeometry(3070, 2015, [1, 0, 0, 1, 0, 0], false, false, true);
  expect([full.width, full.height]).toEqual([3070, 2015]);
  expect(full.forward).toEqual([1, 0, 0, 1, 0, 0]);
  // Rotated sources measure the oriented size.
  const rotated = spatialGeometry(3070, 2015, [0, 1, -1, 0, 2015, 0], false, false, true);
  expect([rotated.width, rotated.height]).toEqual([2015, 3070]);
});

test('the slide mount reads as off when absent, turns on the spatial pass and takes the last uniform slot', () => {
  expect(ADDED_AMOUNTS).toContain('slide');
  const stored: Record<string, unknown> = { ...cameraSettings('retro-film') };
  delete stored.slide;
  expect(copyCameraSettings(stored as Settings)).toMatchObject({ slide: 0 });
  expect(() => copyCameraSettings({ ...cameraSettings('retro-film'), slide: -0.1 })).toThrow();
  const plain = { ...cameraSettings('light-afternoon'), ...NO_RETRO, ...NO_GRADE, grain: 0, bloom: 0 };
  expect(hasSpatialEffects(plain)).toBe(false);
  expect(hasSpatialEffects({ ...plain, slide: 1 })).toBe(true);
  expect(textureSummary({ ...plain, slide: 1 })).toEqual(['슬라이드 100']);
  const prism = SPATIAL_SKSL.indexOf('uniform float prism;'), slide = SPATIAL_SKSL.indexOf('uniform float slide;');
  expect(prism).toBeGreaterThan(0); expect(slide).toBeGreaterThan(prism);
  expect(SPATIAL_SKSL.indexOf('uniform float directFlash;')).toBeGreaterThan(slide);
  // The mount is drawn over the finished photo and keeps the date stamp inside the window.
  expect(SPATIAL_SKSL).toContain('mix(mixed, slideColor(normalized), slideMask(normalized))');
  expect(SPATIAL_SKSL).toContain('max(stampInset(), slideInset())');
  expect(MOUNT_SKSL).toContain('uniform float slide;');
});
