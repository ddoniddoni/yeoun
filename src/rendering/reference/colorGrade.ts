import { HSL_BANDS, HSL_CENTERS, type ColorGradeControls, type HslBand } from '../../domain/filters/colorGrade.ts';
import type { Rgb } from '../../domain/filters/types.ts';

const LUMA = [0.2126, 0.7152, 0.0722] as const;
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
};
const fract = (value: number) => value - Math.floor(value);
const luma = (color: Rgb) => color[0] * LUMA[0] + color[1] * LUMA[1] + color[2] * LUMA[2];

/** Distance to the previous and next band centres, in degrees. */
export function bandSpan(band: HslBand): readonly [number, number] {
  const index = HSL_BANDS.indexOf(band);
  const center = HSL_CENTERS[band];
  const before = HSL_CENTERS[HSL_BANDS[(index + HSL_BANDS.length - 1) % HSL_BANDS.length]!];
  const after = HSL_CENTERS[HSL_BANDS[(index + 1) % HSL_BANDS.length]!];
  return [((center - before) % 360 + 360) % 360, ((after - center) % 360 + 360) % 360];
}

/** Mirrors bandWeight in COLOR_GRADE_SKSL; the six weights sum to 1 at every hue. */
export function bandWeight(hueDegrees: number, band: HslBand): number {
  const [before, after] = bandSpan(band);
  const d = ((hueDegrees - HSL_CENTERS[band] + 540) % 360 + 360) % 360 - 180;
  const t = d >= 0 ? d / after : -d / before;
  return t >= 1 ? 0 : 1 - smoothstep(0, 1, t);
}

export function hueRgb(turns: number): Rgb {
  return [1, 2 / 3, 1 / 3].map(offset => clamp01(Math.abs(fract(turns + offset) * 6 - 3) - 1)) as unknown as Rgb;
}

/** Encoded sRGB in, encoded sRGB out. Mirrors hslShift. */
export function hslShift(color: Rgb, grade: ColorGradeControls): Rgb {
  let hueShift = 0, saturationShift = 0, luminanceShift = 0;
  const hi = Math.max(...color), lo = Math.min(...color), chroma = hi - lo;
  const active = HSL_BANDS.some(band => grade[`${band}Hue`] !== 0 || grade[`${band}Saturation`] !== 0 || grade[`${band}Luminance`] !== 0);
  if (!active || chroma <= 0.0001) return [...color];
  const [r, g, b] = color;
  const sector = hi === r ? (((g - b) / chroma) % 6 + 6) % 6 : hi === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4;
  const h = sector * 60;
  for (const band of HSL_BANDS) {
    const weight = bandWeight(h, band);
    hueShift += grade[`${band}Hue`] * weight;
    saturationShift += grade[`${band}Saturation`] * weight;
    luminanceShift += grade[`${band}Luminance`] * weight;
  }
  const s = chroma / hi;
  const saturation = clamp01(s * (1 + saturationShift));
  const lift = luminanceShift * smoothstep(0, 0.25, s);
  const value = lift < 0 ? hi * Math.pow(2, 0.8 * lift) : Math.pow(hi, Math.pow(2, -0.8 * lift));
  const hue = hueRgb((h + 30 * hueShift) / 360);
  return hue.map(channel => value * (1 + (channel - 1) * saturation)) as unknown as Rgb;
}

/** Mirrors splitTone: luminance-neutral tints, shadows below and highlights above a balance-moved pivot. */
export function splitTone(color: Rgb, grade: ColorGradeControls): Rgb {
  if (grade.shadowTint <= 0 && grade.highlightTint <= 0) return [...color];
  const y = luma(color);
  const pivot = 0.5 - 0.25 * grade.splitBalance;
  const highlight = smoothstep(pivot - 0.4, pivot + 0.4, y);
  const tint = (turns: number) => { const rgb = hueRgb(turns); const offset = luma(rgb); return rgb.map(value => value - offset); };
  const shadow = tint(grade.shadowHue), light = tint(grade.highlightHue);
  return color.map((value, index) => clamp01(value + 0.16 * (shadow[index]! * grade.shadowTint * (1 - highlight) +
    light[index]! * grade.highlightTint * highlight))) as unknown as Rgb;
}
