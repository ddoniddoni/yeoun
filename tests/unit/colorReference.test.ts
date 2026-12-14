import schema from '../../spec/filters.schema.json';
import seed from '../../spec/filters.seed.json';
import { createFilterSeedValidator } from '../../scripts/lib/filterSeed';
import type { FilterAuthoring, Rgb, ToneCurve } from '../../src/domain/filters/types';
import { createAuthoringTransform } from '../../src/rendering/reference/authoring';
import {
  encodedLuma, hsvToRgb, linearToSrgbChannel, rgbToHsv, smoothstep, srgbToLinearChannel, wrapHue,
  type Hsv,
} from '../../src/rendering/reference/color';
import { createToneCurve } from '../../src/rendering/reference/toneCurve';

const IDENTITY_CURVE: ToneCurve = [[0, 0], [0.2, 0.2], [0.4, 0.4], [0.6, 0.6], [0.8, 0.8], [1, 1]];
const SAMPLES: readonly Rgb[] = [
  [0, 0, 0], [0, 0, 1], [0, 1, 0], [0, 1, 1],
  [1, 0, 0], [1, 0, 1], [1, 1, 0], [1, 1, 1],
  [0.18, 0.18, 0.18], [0.13, 0.47, 0.83], [0.04045, 0.5, 0.91],
];

function definition(overrides: Partial<FilterAuthoring> = {}): FilterAuthoring {
  return {
    colorSpace: 'srgb-encoded', exposureEv: 0, saturation: 1,
    toneCurve: IDENTITY_CURVE, shadowTintRgb: [0, 0, 0], highlightTintRgb: [0, 0, 0], hueBands: [],
    ...overrides,
  };
}

function expectRgb(actual: Rgb, expected: Rgb): void {
  expect(actual[0]).toBeCloseTo(expected[0], 12);
  expect(actual[1]).toBeCloseTo(expected[1], 12);
  expect(actual[2]).toBeCloseTo(expected[2], 12);
}

test.each([
  { encoded: 0, linear: 0 },
  { encoded: 0.04045, linear: 0.0031308049535603713 },
  { encoded: 0.5, linear: 0.21404114048223255 },
  { encoded: 1, linear: 1 },
])('sRGB decoding reference at $encoded', ({ encoded, linear }) => {
  expect(srgbToLinearChannel(encoded)).toBeCloseTo(linear, 12);
});

test.each([
  { linear: 0, encoded: 0 },
  { linear: 0.0031308, encoded: 0.040449936 },
  { linear: 0.18, encoded: 0.46135612950044164 },
  { linear: 1, encoded: 1 },
])('sRGB encoding reference at $linear', ({ linear, encoded }) => {
  expect(linearToSrgbChannel(linear)).toBeCloseTo(encoded, 12);
});

test.each([0, 0.040449, 0.04045, 0.040451, 0.18, 0.5, 1])('sRGB round trip near endpoints and breakpoint: %s', value => {
  // The specified encoded/linear breakpoints are rounded independently.
  expect(Math.abs(linearToSrgbChannel(srgbToLinearChannel(value)) - value)).toBeLessThan(1e-7);
});

test.each([NaN, Infinity, -Infinity, -0.01, 1.01])('rejects invalid normalized channels: %s', value => {
  expect(() => srgbToLinearChannel(value)).toThrow(RangeError);
  expect(() => linearToSrgbChannel(value)).toThrow(RangeError);
  expect(() => createAuthoringTransform(definition())([value, 0, 0])).toThrow(RangeError);
});

test('smoothstep has clamped endpoints, a midpoint, and rejects invalid edges', () => {
  expect(smoothstep(0.2, 0.8, 0)).toBe(0);
  expect(smoothstep(0.2, 0.8, 0.5)).toBeCloseTo(0.5, 14);
  expect(smoothstep(0.2, 0.8, 1)).toBe(1);
  expect(() => smoothstep(1, 1, 0.5)).toThrow(RangeError);
  expect(() => smoothstep(0, 1, NaN)).toThrow(RangeError);
});

const HSV_CASES: readonly { rgb: Rgb; hsv: Hsv }[] = [
  { rgb: [1, 0, 0], hsv: [0, 1, 1] }, { rgb: [1, 1, 0], hsv: [60, 1, 1] },
  { rgb: [0, 1, 0], hsv: [120, 1, 1] }, { rgb: [0, 1, 1], hsv: [180, 1, 1] },
  { rgb: [0, 0, 1], hsv: [240, 1, 1] }, { rgb: [1, 0, 1], hsv: [300, 1, 1] },
  { rgb: [0, 0, 0], hsv: [0, 0, 0] }, { rgb: [0.4, 0.4, 0.4], hsv: [0, 0, 0.4] },
];
test.each(HSV_CASES)('HSV sectors and achromatic hue: $hsv', ({ rgb, hsv }) => {
  expect(rgbToHsv(rgb)).toEqual(hsv);
  expectRgb(hsvToRgb(hsv), rgb);
});

test('HSV wraps across red and rejects non-normalized components', () => {
  expect(wrapHue(-10)).toBe(350);
  expect(wrapHue(720)).toBe(0);
  expectRgb(hsvToRgb([359, 1, 1]), [1, 0, 1 / 60]);
  expect(() => hsvToRgb([360, 1, 1])).toThrow(RangeError);
  expect(() => hsvToRgb([0, NaN, 1])).toThrow(RangeError);
  expect(() => wrapHue(Infinity)).toThrow(RangeError);
});

test.each(SAMPLES.map(input => ({ input })))('neutral authoring and RGB/HSV round trip: $input', ({ input }) => {
  expectRgb(createAuthoringTransform(definition())(input), input);
  expectRgb(hsvToRgb(rgbToHsv(input)), input);
});

test('exposure is applied in linear RGB, once, before clipping highlights', () => {
  // Encoded values for linear 0.25 and 0.5; +1 EV doubles linear light.
  const up = createAuthoringTransform(definition({ exposureEv: 1 }));
  const down = createAuthoringTransform(definition({ exposureEv: -1 }));
  expectRgb(up([0.5370987304831942, 0, 0]), [0.7353569830524495, 0, 0]);
  expectRgb(down([0.7353569830524495, 0, 0]), [0.5370987304831942, 0, 0]);
  expectRgb(up([0.9, 0.9, 0.9]), [1, 1, 1]);
});

test('tone curve preserves knots and uses linear interpolation including flat segments', () => {
  const curve: ToneCurve = [[0, 0.1], [0.2, 0.2], [0.4, 0.2], [0.6, 0.7], [0.8, 0.9], [1, 1]];
  const tone = createToneCurve(curve);
  for (const [x, y] of curve) expect(tone(x)).toBe(y);
  expect(tone(0.3)).toBeCloseTo(0.2, 14);
  expect(tone(0.5)).toBeCloseTo(0.45, 14);
  expect(tone(0.9)).toBeCloseTo(0.95, 14);
  expect(() => tone(NaN)).toThrow(RangeError);
});

test.each([
  { curve: [[0.1, 0], [0.2, 0.2], [0.4, 0.4], [0.6, 0.6], [0.8, 0.8], [1, 1]] },
  { curve: [[0, 0], [0.2, 0.2], [0.2, 0.4], [0.6, 0.6], [0.8, 0.8], [1, 1]] },
  { curve: [[0, 0], [0.2, 0.2], [0.4, 0.1], [0.6, 0.6], [0.8, 0.8], [1, 1]] },
  { curve: [[0, 0], [0.2, NaN], [0.4, 0.4], [0.6, 0.6], [0.8, 0.8], [1, 1]] },
] satisfies { curve: ToneCurve }[])('rejects undefined or invalid tone interpolation: $curve', ({ curve }) => {
  expect(() => createToneCurve(curve)).toThrow(RangeError);
});

test('shadow and highlight tints use separate masks and clip after addition', () => {
  const transform = createAuthoringTransform(definition({
    shadowTintRgb: [0.05, -0.05, 0.02], highlightTintRgb: [-0.1, 0.05, -0.02],
  }));
  expectRgb(transform([0, 0, 0]), [0.05, 0, 0.02]);
  expectRgb(transform([1, 1, 1]), [0.9, 1, 0.98]);
});

test('a hue band preserves value and can change hue or saturation', () => {
  const band = { centerDeg: 0, halfWidthDeg: 90, shiftDeg: 30, saturationMultiplier: 1 };
  expectRgb(createAuthoringTransform(definition({ hueBands: [band] }))([1, 0, 0]), [1, 0.5, 0]);
  expectRgb(createAuthoringTransform(definition({ hueBands: [{ ...band, shiftDeg: -30 }] }))([1, 0, 0]), [1, 0, 0.5]);
  expectRgb(createAuthoringTransform(definition({ hueBands: [{ ...band, shiftDeg: 0, saturationMultiplier: 0.5 }] }))([1, 0, 0]), [1, 0.5, 0.5]);
});

test('hue band distance is circular and a partial weight is not amplified to one', () => {
  const transform = createAuthoringTransform(definition({
    hueBands: [{ centerDeg: 359, halfWidthDeg: 2, shiftDeg: 20, saturationMultiplier: 1 }],
  }));
  expectRgb(transform([1, 0, 0]), [1, 1 / 6, 0]);
});

test('overlapping bands use the original hue and normalize their combined weight', () => {
  const bands = [
    { centerDeg: 0, halfWidthDeg: 90, shiftDeg: 30, saturationMultiplier: 1.5 },
    { centerDeg: 0, halfWidthDeg: 90, shiftDeg: -10, saturationMultiplier: 0.5 },
  ];
  expectRgb(createAuthoringTransform(definition({ hueBands: bands }))([1, 0, 0]), [1, 1 / 6, 0]);
});

test('band order does not change output or mutate the supplied list', () => {
  const bands = [
    { centerDeg: 350, halfWidthDeg: 80, shiftDeg: -13, saturationMultiplier: 0.8 },
    { centerDeg: 20, halfWidthDeg: 60, shiftDeg: 23, saturationMultiplier: 1.4 },
    { centerDeg: 0, halfWidthDeg: 40, shiftDeg: 7, saturationMultiplier: 1.1 },
  ];
  const before = JSON.stringify(bands);
  const forward = createAuthoringTransform(definition({ hueBands: bands }));
  const reverse = createAuthoringTransform(definition({ hueBands: [...bands].reverse() }));
  for (const rgb of SAMPLES) expect(forward(rgb)).toEqual(reverse(rgb));
  expect(JSON.stringify(bands)).toBe(before);
});

test('hue mask protects near grays and fades in smoothly', () => {
  const transform = createAuthoringTransform(definition({
    hueBands: [{ centerDeg: 0, halfWidthDeg: 90, shiftDeg: 20, saturationMultiplier: 1 }],
  }));
  expectRgb(transform([0.4, 0.4, 0.4]), [0.4, 0.4, 0.4]);
  expectRgb(transform([1, 0.96, 0.96]), [1, 0.96, 0.96]);
  expectRgb(transform([1, 0.85, 0.85]), [1, 0.875, 0.85]);
});

test('tone, tint, hue and final encoded saturation are applied in the specified order', () => {
  const transform = createAuthoringTransform(definition({
    toneCurve: [[0, 0.1], [0.2, 0.2], [0.4, 0.4], [0.6, 0.6], [0.8, 0.8], [1, 1]],
    shadowTintRgb: [0.1, 0, 0], saturation: 0,
    hueBands: [{ centerDeg: 0, halfWidthDeg: 90, shiftDeg: 30, saturationMultiplier: 1 }],
  }));
  // Black -> gray 0.1 -> [0.2, 0.1, 0.1] -> [0.2, 0.15, 0.1] -> gray.
  expectRgb(transform([0, 0, 0]), [0.15702, 0.15702, 0.15702]);
});

test('a created transform retains its settings after the authoring source changes', () => {
  const point: [number, number] = [0.2, 0.2];
  const shadow: [number, number, number] = [0.05, 0, 0];
  const band = { centerDeg: 0, halfWidthDeg: 90, shiftDeg: 20, saturationMultiplier: 1 };
  const authoring = {
    ...definition(), shadowTintRgb: shadow, hueBands: [band],
    toneCurve: [[0, 0], point, [0.4, 0.4], [0.6, 0.6], [0.8, 0.8], [1, 1]] as const,
  };
  const transform = createAuthoringTransform(authoring);
  const input: Rgb = [0.3, 0.1, 0.1];
  const before = transform(input);
  authoring.exposureEv = 1;
  authoring.saturation = 0;
  shadow[0] = 0.1;
  point[1] = 0.9;
  band.shiftDeg = -30;
  expect(transform(input)).toEqual(before);
  expect(input).toEqual([0.3, 0.1, 0.1]);
});

test.each([
  { exposureEv: Infinity }, { exposureEv: 1.1 }, { saturation: -0.1 },
  { shadowTintRgb: [NaN, 0, 0] }, { highlightTintRgb: [0, 0, 0.11] },
  { hueBands: [{ centerDeg: 360, halfWidthDeg: 20, shiftDeg: 0, saturationMultiplier: 1 }] },
  { hueBands: [{ centerDeg: 0, halfWidthDeg: 0, shiftDeg: 0, saturationMultiplier: 1 }] },
] satisfies Partial<FilterAuthoring>[])('rejects invalid authoring values without coercion: %j', overrides => {
  expect(() => createAuthoringTransform(definition(overrides))).toThrow(RangeError);
});

test('existing seed drafts produce finite, bounded, deterministic RGB values', () => {
  const result = createFilterSeedValidator(schema)(seed);
  if (!result.ok) throw new Error('The authoring seed must pass validation before rendering');
  for (const filter of result.data.filters) {
    const transform = createAuthoringTransform(filter.authoring);
    for (const input of SAMPLES) {
      const output = transform(input);
      expect(transform(input)).toEqual(output);
      for (const channel of output) {
        expect(Number.isFinite(channel)).toBe(true);
        expect(channel).toBeGreaterThanOrEqual(0);
        expect(channel).toBeLessThanOrEqual(1);
      }
    }
  }
});


test('film keeps the neutral ramp neutral with deep blacks and separated highlights', () => {
  const result = createFilterSeedValidator(schema)(seed);
  if (!result.ok) throw new Error('The film seed must pass validation before rendering');
  const film = result.data.filters.find(filter => filter.id === 'retro-film');
  if (!film) throw new Error('Missing film look');
  const transform = createAuthoringTransform(film.authoring);
  let previous = -1;
  for (let step = 0; step <= 100; step += 1) {
    const gray = step / 100;
    const output = transform([gray, gray, gray]);
    // No green shadow or orange highlight veil on neutral objects.
    expect(output[0]).toBeCloseTo(output[1], 12);
    expect(output[1]).toBeCloseTo(output[2], 12);
    expect(output[0]).toBeGreaterThan(previous);
    previous = output[0];
  }
  expect(transform([0, 0, 0])[0]).toBeLessThan(0.03);
  expect(transform([1, 1, 1])[0]).toBeGreaterThan(0.95);
  expect(transform([0.18, 0.18, 0.18])[0]).toBeLessThan(0.18);
});

const NEUTRAL_LOOKS = [
  'light-afternoon', 'time-summer', 'retro-rose', 'retro-travel',
  'light-milk', 'light-spring', 'time-diary', 'time-night', 'scene-rain', 'scene-ending',
  'portrait-clear', 'portrait-peach', 'food-table', 'food-cafe',
];

test.each(NEUTRAL_LOOKS)('%s preserves the neutral axis without a colored veil', id => {
  const result = createFilterSeedValidator(schema)(seed);
  if (!result.ok) throw new Error('Invalid authoring seed');
  const filter = result.data.filters.find(item => item.id === id)!;
  const transform = createAuthoringTransform(filter.authoring);
  let previous = -1;
  for (let step = 0; step <= 100; step += 1) {
    const gray = step / 100;
    const output = transform([gray, gray, gray]);
    expect(output[0]).toBeCloseTo(output[1], 12);
    expect(output[1]).toBeCloseTo(output[2], 12);
    // Distinct near-white inputs must not collapse to the same exposure-clipped white.
    expect(output[0]).toBeGreaterThan(previous);
    previous = output[0];
  }
  expect(transform([0, 0, 0])[0]).toBeLessThan(0.05);
  expect(transform([1, 1, 1])[0]).toBeGreaterThan(0.95);
  // A few warm brown/peach samples guard against green/blue crossover, not skin quality approval.
  const warmSamples: readonly Rgb[] = [[0.33, 0.2, 0.15], [0.62, 0.4, 0.28], [0.9, 0.73, 0.63]];
  for (const input of warmSamples) {
    const output = transform(input);
    expect(output[0]).toBeGreaterThan(output[1]);
    expect(output[1]).toBeGreaterThan(output[2]);
  }
});

const FULL_GRADE = {
  hueCompress: [{ centerDeg: 30, halfWidthDeg: 60, amount: 0.5 }],
  hueLuma: [{ centerDeg: 240, halfWidthDeg: 45, gain: -0.2 }],
  lumaSaturation: { shadows: 0.5, highlights: 0.7 }, vibrance: 0.4, density: 0.6,
};

test('an absent, empty or neutral grade leaves the original authoring result untouched', () => {
  const base = createAuthoringTransform(definition({ saturation: 0.9 }));
  for (const grade of [{}, { hueCompress: [], hueLuma: [], lumaSaturation: { shadows: 1, highlights: 1 }, vibrance: 0, density: 0 }]) {
    const graded = createAuthoringTransform(definition({ saturation: 0.9, grade }));
    for (const input of SAMPLES) expect(graded(input)).toEqual(base(input));
  }
});

test('every grade term leaves the neutral axis exactly where the tone curve put it', () => {
  const transform = createAuthoringTransform(definition({ grade: FULL_GRADE }));
  for (let step = 0; step <= 100; step += 1) {
    const gray = step / 100;
    expectRgb(transform([gray, gray, gray]), [gray, gray, gray]);
  }
});

test('grade terms: hue compress, hue luma, vibrance, tonal saturation and density', () => {
  const only = (grade: FilterAuthoring['grade']) => createAuthoringTransform(definition({ grade }));
  // Red is 30 degrees from the centre: weight 0.5, so it moves 0.5 * 0.5 * 30 = 7.5 degrees toward orange.
  expectRgb(only({ hueCompress: FULL_GRADE.hueCompress })([1, 0, 0]), [1, 0.125, 0]);
  expectRgb(only({ hueLuma: FULL_GRADE.hueLuma })([0, 0, 1]), [0, 0, 0.8]);
  // HSV saturation 0.2 leaves 80% of the vibrance: chroma scales by 1 + 0.5 * 0.8.
  expectRgb(only({ vibrance: 0.5 })([0.5, 0.4, 0.4]), [0.531496, 0.391496, 0.391496]);
  expectRgb(only({ lumaSaturation: { shadows: 0, highlights: 1 } })([0.1, 0.05, 0.05]), [0.06063, 0.06063, 0.06063]);
  expectRgb(only({ density: 1 })([1, 0, 0]), [0.6, 0, 0]);
});

test('hue compress never folds neighbouring hues over each other', () => {
  const transform = createAuthoringTransform(definition({ grade: { hueCompress: [{ centerDeg: 190, halfWidthDeg: 70, amount: 0.8 }] } }));
  let previous = -1;
  for (let hue = 100; hue <= 280; hue += 1) {
    const next = rgbToHsv(transform(hsvToRgb([hue, 1, 1])))[0];
    expect(next).toBeGreaterThan(previous);
    previous = next;
  }
});

test.each([
  { hueCompress: [{ centerDeg: 30, halfWidthDeg: 60, amount: 0.81 }] },
  { hueCompress: [{ centerDeg: 360, halfWidthDeg: 60, amount: 0.5 }] },
  { hueLuma: [{ centerDeg: 30, halfWidthDeg: 0, gain: 0.1 }] },
  { hueLuma: [{ centerDeg: 30, halfWidthDeg: 60, gain: 0.51 }] },
  { lumaSaturation: { shadows: 2.1, highlights: 1 } }, { vibrance: -1.1 }, { density: NaN },
] satisfies FilterAuthoring['grade'][])('rejects an out-of-range grade without coercion: %j', grade => {
  expect(() => createAuthoringTransform(definition({ grade }))).toThrow(RangeError);
});

// 2026-12-15: black-and-white looks. Every output is grey; hue only decides how light that grey is.
test.each(['scene-noir', 'portrait-mono'])('%s renders every colour as a neutral grey on a strictly rising ramp', id => {
  const result = createFilterSeedValidator(schema)(seed);
  if (!result.ok) throw new Error('Invalid authoring seed');
  const transform = createAuthoringTransform(result.data.filters.find(item => item.id === id)!.authoring);
  for (let r = 0; r <= 1; r += 0.125) for (let g = 0; g <= 1; g += 0.125) for (let b = 0; b <= 1; b += 0.125) {
    const output = transform([r, g, b]);
    expect(output[0]).toBe(output[1]);
    expect(output[1]).toBe(output[2]);
  }
  let previous = -1;
  for (let step = 0; step <= 100; step += 1) {
    const output = transform([step / 100, step / 100, step / 100])[0];
    expect(output).toBeGreaterThan(previous);
    previous = output;
  }
  expect(transform([0, 0, 0])[0]).toBeLessThan(0.05);
  expect(transform([1, 1, 1])[0]).toBeGreaterThan(0.95);
  // Like a warm lens filter on mono film: a blue sky prints darker than a lighter-than-it skin tone.
  const sky = transform([0.35, 0.6, 0.9])[0], skin = transform([0.85, 0.65, 0.52])[0];
  expect(sky).toBeLessThan(encodedLuma([0.35, 0.6, 0.9]));
  expect(skin).toBeGreaterThan(encodedLuma([0.85, 0.65, 0.52]));
});
