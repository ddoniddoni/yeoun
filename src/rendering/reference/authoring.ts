import type { FilterAuthoring, FilterGrade, HueBand, Rgb } from '../../domain/filters/types.ts';
import {
  assertRange, assertRgbRange, clamp01, encodedLuma, hsvToRgb,
  linearToSrgbChannel, rgbToHsv, smoothstep, srgbToLinearChannel, wrapHue,
} from './color.ts';
import { createToneCurve } from './toneCurve.ts';

function snapshotBands(bands: readonly HueBand[]): HueBand[] {
  const snapshot = bands.map(band => {
    assertRange(band.centerDeg, 0, 360, 'Hue band center');
    assertRange(band.halfWidthDeg, 0, 90, 'Hue band half width');
    if (band.centerDeg === 360 || band.halfWidthDeg === 0) {
      throw new RangeError('Hue band requires center < 360 and half width > 0');
    }
    assertRange(band.shiftDeg, -30, 30, 'Hue band shift');
    assertRange(band.saturationMultiplier, 0, 2, 'Hue band saturation multiplier');
    return {
      centerDeg: band.centerDeg, halfWidthDeg: band.halfWidthDeg,
      shiftDeg: band.shiftDeg, saturationMultiplier: band.saturationMultiplier,
    };
  });
  // Canonical summation order also removes floating-point differences when bands are reordered.
  return snapshot.sort((a, b) => a.centerDeg - b.centerDeg || a.halfWidthDeg - b.halfWidthDeg ||
    a.shiftDeg - b.shiftDeg || a.saturationMultiplier - b.saturationMultiplier);
}

function applyHueBands(rgb: Rgb, bands: readonly HueBand[]): Rgb {
  if (bands.length === 0) return rgb;
  const [hue, saturation, value] = rgbToHsv(rgb);
  const mask = smoothstep(0.05, 0.25, saturation);
  if (mask === 0) return rgb;
  let weightSum = 0;
  let shiftSum = 0;
  let saturationSum = 0;
  for (const band of bands) {
    const distance = Math.abs(hue - band.centerDeg);
    const weight = 1 - smoothstep(0, band.halfWidthDeg, Math.min(distance, 360 - distance));
    weightSum += weight;
    shiftSum += weight * band.shiftDeg;
    saturationSum += weight * (band.saturationMultiplier - 1);
  }
  if (weightSum === 0) return rgb;
  const denominator = Math.max(1, weightSum);
  return hsvToRgb([
    wrapHue(hue + mask * shiftSum / denominator),
    clamp01(saturation * (1 + mask * saturationSum / denominator)),
    value,
  ]);
}

type Grade = Readonly<{
  compress: readonly { centerDeg: number; halfWidthDeg: number; amount: number }[];
  luma: readonly { centerDeg: number; halfWidthDeg: number; gain: number }[];
  shadows: number; highlights: number; vibrance: number; density: number;
}>;

function snapshotGrade(grade: FilterGrade | undefined): Grade | undefined {
  if (!grade) return undefined;
  const band = (centerDeg: number, halfWidthDeg: number, name: string) => {
    assertRange(centerDeg, 0, 360, `${name} center`);
    assertRange(halfWidthDeg, 0, 90, `${name} half width`);
    if (centerDeg === 360 || halfWidthDeg === 0) throw new RangeError(`${name} requires center < 360 and half width > 0`);
  };
  const compress = (grade.hueCompress ?? []).map(item => {
    band(item.centerDeg, item.halfWidthDeg, 'Hue compress');
    // Below 1 the remapped hue stays strictly increasing, so neighbouring hues never fold over.
    assertRange(item.amount, 0, 0.8, 'Hue compress amount');
    return { centerDeg: item.centerDeg, halfWidthDeg: item.halfWidthDeg, amount: item.amount };
  }).sort((a, b) => a.centerDeg - b.centerDeg || a.halfWidthDeg - b.halfWidthDeg || a.amount - b.amount);
  const luma = (grade.hueLuma ?? []).map(item => {
    band(item.centerDeg, item.halfWidthDeg, 'Hue luma');
    assertRange(item.gain, -0.5, 0.5, 'Hue luma gain');
    return { centerDeg: item.centerDeg, halfWidthDeg: item.halfWidthDeg, gain: item.gain };
  }).sort((a, b) => a.centerDeg - b.centerDeg || a.halfWidthDeg - b.halfWidthDeg || a.gain - b.gain);
  const shadows = grade.lumaSaturation?.shadows ?? 1;
  const highlights = grade.lumaSaturation?.highlights ?? 1;
  const vibrance = grade.vibrance ?? 0;
  const density = grade.density ?? 0;
  assertRange(shadows, 0, 2, 'Shadow saturation');
  assertRange(highlights, 0, 2, 'Highlight saturation');
  assertRange(vibrance, -1, 1, 'Vibrance');
  assertRange(density, 0, 1, 'Density');
  if (compress.length === 0 && luma.length === 0 && shadows === 1 && highlights === 1 && vibrance === 0 && density === 0) {
    return undefined;
  }
  return { compress, luma, shadows, highlights, vibrance, density };
}

function hueWeight(hue: number, centerDeg: number, halfWidthDeg: number): number {
  const distance = Math.abs(hue - centerDeg);
  return 1 - smoothstep(0, halfWidthDeg, Math.min(distance, 360 - distance));
}

/** Hue palette terms. Both read the same incoming H/S, so their order cannot matter. */
function applyGradeHue(rgb: Rgb, grade: Grade): Rgb {
  if (grade.compress.length === 0 && grade.luma.length === 0) return rgb;
  const [hue, saturation, value] = rgbToHsv(rgb);
  const mask = smoothstep(0.05, 0.25, saturation);
  if (mask === 0) return rgb;
  let compressWeight = 0;
  let shift = 0;
  for (const item of grade.compress) {
    const weight = hueWeight(hue, item.centerDeg, item.halfWidthDeg);
    // Signed shortest arc toward the centre, within (-180, 180].
    const toward = ((item.centerDeg - hue + 540) % 360) - 180;
    compressWeight += weight;
    shift += weight * item.amount * toward;
  }
  let lumaWeight = 0;
  let gain = 0;
  for (const item of grade.luma) {
    const weight = hueWeight(hue, item.centerDeg, item.halfWidthDeg);
    lumaWeight += weight;
    gain += weight * item.gain;
  }
  return hsvToRgb([
    wrapHue(hue + mask * shift / Math.max(1, compressWeight)),
    saturation,
    clamp01(value * (1 + mask * gain / Math.max(1, lumaWeight))),
  ]);
}

/**
 * Analytic RGB transform for render contract 0.1.0, docs/02_FILTER_ENGINE.md §5.
 * Input/output: normalized SDR encoded sRGB. Call once per look, then once per LUT sample.
 * Accept schema-validated authoring data; this also guards numeric ranges and curve semantics.
 * An optional grade adds hue compress/luma, tonal saturation, vibrance and density after the hue bands.
 * Does not apply camera exposure, grain, bloom, master intensity, or alpha processing.
 */
export function createAuthoringTransform(authoring: FilterAuthoring): (input: Rgb) => Rgb {
  if (authoring.colorSpace !== 'srgb-encoded') throw new RangeError('Expected srgb-encoded authoring data');
  assertRange(authoring.exposureEv, -1, 1, 'Authoring exposure EV');
  assertRange(authoring.saturation, 0, 2, 'Authoring saturation');
  assertRgbRange(authoring.shadowTintRgb, -0.1, 0.1, 'Shadow tint');
  assertRgbRange(authoring.highlightTintRgb, -0.1, 0.1, 'Highlight tint');

  const gain = 2 ** authoring.exposureEv;
  const saturation = authoring.saturation;
  const shadow: Rgb = [...authoring.shadowTintRgb];
  const highlight: Rgb = [...authoring.highlightTintRgb];
  const tone = createToneCurve(authoring.toneCurve);
  const bands = snapshotBands(authoring.hueBands);
  const grade = snapshotGrade(authoring.grade);
  // A neutral exposure needs no transfer-function round trip, including at its rounded breakpoint.
  const exposeAndTone = (channel: number) => tone(gain === 1
    ? channel
    : linearToSrgbChannel(clamp01(srgbToLinearChannel(channel) * gain)));

  return input => {
    assertRgbRange(input);
    const curved: Rgb = [exposeAndTone(input[0]), exposeAndTone(input[1]), exposeAndTone(input[2])];
    // Compute both masks before applying either tint.
    const brightness = encodedLuma(curved);
    const shadowWeight = 1 - smoothstep(0.15, 0.55, brightness);
    const highlightWeight = smoothstep(0.45, 0.90, brightness);
    const tinted: Rgb = [
      clamp01(curved[0] + shadow[0] * shadowWeight + highlight[0] * highlightWeight),
      clamp01(curved[1] + shadow[1] * shadowWeight + highlight[1] * highlightWeight),
      clamp01(curved[2] + shadow[2] * shadowWeight + highlight[2] * highlightWeight),
    ];
    const banded = applyHueBands(tinted, bands);
    if (!grade) {
      const luma = encodedLuma(banded);
      return [
        clamp01(luma + (banded[0] - luma) * saturation),
        clamp01(luma + (banded[1] - luma) * saturation),
        clamp01(luma + (banded[2] - luma) * saturation),
      ];
    }
    const adjusted = applyGradeHue(banded, grade);
    const luma = encodedLuma(adjusted);
    // Tonal saturation and vibrance scale chroma only; a gray input has none to scale.
    const tonal = 1 + (grade.shadows - 1) * (1 - smoothstep(0.1, 0.5, luma)) +
      (grade.highlights - 1) * smoothstep(0.5, 0.9, luma);
    const chroma = saturation * tonal * (1 + grade.vibrance * (1 - rgbToHsv(adjusted)[1]));
    const saturated: Rgb = [
      clamp01(luma + (adjusted[0] - luma) * chroma),
      clamp01(luma + (adjusted[1] - luma) * chroma),
      clamp01(luma + (adjusted[2] - luma) * chroma),
    ];
    if (grade.density === 0) return saturated;
    // Subtractive-film density: the purer the colour, the darker it prints.
    const scale = 1 - 0.4 * grade.density * rgbToHsv(saturated)[1];
    return [saturated[0] * scale, saturated[1] * scale, saturated[2] * scale];
  };
}
