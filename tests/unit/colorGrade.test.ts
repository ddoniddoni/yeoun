import { cameraSettings, cameraSettingsKey, copyCameraSettings } from '../../src/domain/filters/cameraSettings';
import {
  COLOR_GRADE_KEYS, HSL_ADJUSTMENTS, HSL_BANDS, HSL_CENTERS, NO_GRADE, colorGradeUniforms, copyColorGrade, hasColorGrade,
} from '../../src/domain/filters/colorGrade';
import { NO_RETRO, NO_TONE, hasSpatialEffects } from '../../src/domain/filters/retroControls';
import { bandSpan, bandWeight, hslShift, splitTone } from '../../src/rendering/reference/colorGrade';
import { COLOR_GRADE_SKSL } from '../../src/rendering/shaders/colorGrade';
import type { Rgb } from '../../src/domain/filters/types';

type Settings = ReturnType<typeof cameraSettings>;
const luma = (c: Rgb) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
const hueOf = (c: Rgb) => {
  const hi = Math.max(...c), lo = Math.min(...c), d = hi - lo;
  const h = hi === c[0] ? ((c[1] - c[2]) / d + 6) % 6 : hi === c[1] ? (c[2] - c[0]) / d + 2 : (c[0] - c[1]) / d + 4;
  return h * 60;
};

test('settings stored before colour grading read every grade as off; values are validated and whitelisted', () => {
  const stored: Record<string, unknown> = { ...cameraSettings('light-afternoon') };
  for (const key of COLOR_GRADE_KEYS) delete stored[key];
  expect(copyCameraSettings(stored as Settings)).toEqual(cameraSettings('light-afternoon'));
  const graded = copyCameraSettings({ ...cameraSettings('light-afternoon'), blueLuminance: -0.6, shadowHue: 0.5, shadowTint: 0.4, splitBalance: 0.2 });
  expect(graded).toMatchObject({ blueLuminance: -0.6, shadowHue: 0.5, shadowTint: 0.4, splitBalance: 0.2 });
  expect(cameraSettingsKey(graded)).not.toBe(cameraSettingsKey(cameraSettings('light-afternoon')));
  for (const [key, value] of [['redHue', 1.1], ['greenSaturation', -1.1], ['shadowTint', -0.1], ['highlightHue', 1.5],
    ['splitBalance', NaN], ['purpleLuminance', '0.2'], ['shadowTint', null]] as const) {
    expect(() => copyCameraSettings({ ...cameraSettings('light-afternoon'), [key]: value } as unknown as Settings)).toThrow('색 보정');
  }
  // The original never carries a grade, and unknown fields are dropped.
  expect(copyCameraSettings({ ...cameraSettings('original'), redHue: 0.5, shadowTint: 1 })).toMatchObject({ redHue: 0, shadowTint: 0 });
  expect(copyColorGrade({ redHue: 0.5, extra: 1 } as never, false)).not.toHaveProperty('extra');
  expect(cameraSettings('scene-noir')).toMatchObject(NO_GRADE);
});

test('a grade alone sends the photo through the spatial pass, and uniforms follow the SkSL declaration order', () => {
  const plain = { ...cameraSettings('light-afternoon'), ...NO_RETRO, ...NO_TONE, grain: 0, bloom: 0 };
  expect(hasSpatialEffects(plain)).toBe(false);
  expect(hasSpatialEffects({ ...plain, greenHue: -0.2 })).toBe(true);
  expect(hasSpatialEffects({ ...plain, highlightTint: 0.1 })).toBe(true);
  // A hue or balance with no tint changes nothing.
  expect(hasColorGrade({ ...NO_GRADE, shadowHue: 0.5, splitBalance: 1 })).toBe(false);
  const uniforms = colorGradeUniforms({ ...NO_GRADE, redHue: 0.1, redSaturation: 0.2, purpleLuminance: 0.3, shadowHue: 0.4, shadowTint: 0.5, splitBalance: -0.6 });
  expect(uniforms).toHaveLength(HSL_ADJUSTMENTS.length + 5);
  expect(uniforms.slice(0, 2)).toEqual([0.1, 0.2]);
  expect(uniforms[17]).toBe(0.3);
  expect(uniforms.slice(18)).toEqual([0.4, 0.5, 0, 0, -0.6]);
  const declared = [...COLOR_GRADE_SKSL.matchAll(/uniform float(\d)? (\w+);/g)].map(([, size, name]) => [name, Number(size ?? 1)]);
  expect(declared).toEqual([...HSL_BANDS.map(band => [`hsl${band[0]!.toUpperCase()}${band.slice(1)}`, 3]),
    ['shadowTone', 2], ['highlightTone', 2], ['splitBalance', 1]]);
  expect(() => colorGradeUniforms({ ...NO_GRADE, shadowTint: 2 })).toThrow('grade');
});

test('HSL bands blend smoothly around the hue circle and leave greys alone', () => {
  for (let hue = 0; hue < 360; hue += 0.25) {
    expect(HSL_BANDS.reduce((sum, band) => sum + bandWeight(hue, band), 0)).toBeCloseTo(1, 10);
  }
  for (const band of HSL_BANDS) expect(bandWeight(HSL_CENTERS[band], band)).toBe(1);
  // The shader spells the same centres and spans out, in band order.
  const spelled = [...COLOR_GRADE_SKSL.matchAll(/bandWeight\(h, ([\d.]+), ([\d.]+), ([\d.]+)\)/g)].map(match => match.slice(1).map(Number));
  expect(spelled).toEqual(HSL_BANDS.map(band => [HSL_CENTERS[band], ...bandSpan(band)]));
  const grade = { ...NO_GRADE, redHue: 1, orangeSaturation: -1, blueLuminance: -1, greenSaturation: 1, purpleLuminance: 1 };
  for (const grey of [0, 0.18, 0.5, 1]) expect(hslShift([grey, grey, grey], grade)).toEqual([grey, grey, grey]);
  // Untouched grade is the identity for colours too.
  expect(hslShift([0.8, 0.3, 0.1], NO_GRADE)).toEqual([0.8, 0.3, 0.1]);
});

test('each HSL channel moves only its own band: hue, saturation and luminance', () => {
  const sky: Rgb = [0.35, 0.55, 0.85];
  const leaf: Rgb = [0.3, 0.6, 0.2];
  const darkSky = hslShift(sky, { ...NO_GRADE, blueLuminance: -1 });
  expect(luma(darkSky)).toBeLessThan(luma(sky) * 0.65);
  const lightSky = hslShift(sky, { ...NO_GRADE, blueLuminance: 1 });
  expect(luma(lightSky)).toBeGreaterThan(luma(sky));
  expect(Math.max(...lightSky)).toBeLessThanOrEqual(1);
  expect(hueOf(darkSky)).toBeCloseTo(hueOf(sky), 4);
  for (let i = 0; i < 3; i++) expect(hslShift(leaf, { ...NO_GRADE, blueLuminance: -1 })[i]).toBeCloseTo(leaf[i]!, 10);
  const greyed = hslShift([0.9, 0.55, 0.2], { ...NO_GRADE, orangeSaturation: -1 });
  expect(Math.max(...greyed) - Math.min(...greyed)).toBeLessThan(0.01);
  // Positive red hue turns red towards orange (up to 30 degrees at the band centre).
  expect(hueOf(hslShift([0.8, 0.2, 0.2], { ...NO_GRADE, redHue: 1 }))).toBeCloseTo(30, 4);
  expect(hueOf(hslShift([0.8, 0.2, 0.2], { ...NO_GRADE, redHue: -1 }))).toBeCloseTo(330, 4);
});

test('split tone tints shadows and highlights without moving brightness, and the balance moves the split', () => {
  const grade = { ...NO_GRADE, shadowHue: 0.5, shadowTint: 1, highlightHue: 0.08, highlightTint: 1 };
  const shadow = splitTone([0.2, 0.2, 0.2], grade);
  const highlight = splitTone([0.8, 0.8, 0.8], grade);
  expect(shadow[2]).toBeGreaterThan(shadow[0]); // teal-ish
  expect(highlight[0]).toBeGreaterThan(highlight[2]); // orange-ish
  expect(luma(shadow)).toBeCloseTo(0.2, 6);
  expect(luma(highlight)).toBeCloseTo(0.8, 6);
  const mid: Rgb = [0.5, 0.5, 0.5];
  const towardsHighlights = splitTone(mid, { ...grade, splitBalance: 1 });
  const towardsShadows = splitTone(mid, { ...grade, splitBalance: -1 });
  expect(towardsHighlights[0] - towardsHighlights[2]).toBeGreaterThan(0);
  expect(towardsShadows[2] - towardsShadows[0]).toBeGreaterThan(0);
  expect(splitTone([0.3, 0.6, 0.2], { ...grade, shadowTint: 0, highlightTint: 0 })).toEqual([0.3, 0.6, 0.2]);
});
