/**
 * Colour grading on top of a look: per-colour hue/saturation/luminance (HSL) and split toning.
 * Added without a renderer version change: every value at 0 leaves earlier output untouched,
 * and settings stored before these existed have no such fields, which means 0.
 */
export const HSL_BANDS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple'] as const;
export type HslBand = typeof HSL_BANDS[number];
export const HSL_CHANNELS = ['Hue', 'Saturation', 'Luminance'] as const;
export type HslChannel = typeof HSL_CHANNELS[number];
export type HslAdjustment = `${HslBand}${HslChannel}`;
/** Signed, -1..1: hue up to +-30 degrees, saturation from grey to double, brightness from x0.57 to a 0.57 gamma lift. */
export const HSL_ADJUSTMENTS: readonly HslAdjustment[] = HSL_BANDS.flatMap(band => HSL_CHANNELS.map(channel => `${band}${channel}` as const));
/** Band centres in degrees on the encoded-sRGB hue circle, in band order. */
export const HSL_CENTERS: Readonly<Record<HslBand, number>> = { red: 0, orange: 30, yellow: 60, green: 120, blue: 225, purple: 285 };

/** Hues are turns 0..1, tints 0..1 and the balance -1..1 (positive gives the highlight tint more of the tonal range). */
export const SPLIT_TONE = ['shadowHue', 'shadowTint', 'highlightHue', 'highlightTint', 'splitBalance'] as const;
export type SplitToneKey = typeof SPLIT_TONE[number];
export type ColorGradeKey = HslAdjustment | SplitToneKey;
export type ColorGradeControls = Readonly<Record<ColorGradeKey, number>>;
export const COLOR_GRADE_KEYS: readonly ColorGradeKey[] = [...HSL_ADJUSTMENTS, ...SPLIT_TONE];
export const NO_GRADE = Object.freeze(Object.fromEntries(COLOR_GRADE_KEYS.map(key => [key, 0]))) as ColorGradeControls;

export function gradeRange(key: ColorGradeKey): readonly [number, number] {
  return key === 'shadowHue' || key === 'highlightHue' || key === 'shadowTint' || key === 'highlightTint' ? [0, 1] : [-1, 1];
}

/** Whitelists and validates; absent means 0. The original keeps no grade. */
export function copyColorGrade(input: Partial<Record<ColorGradeKey, unknown>>, original: boolean): ColorGradeControls {
  return Object.freeze(Object.fromEntries(COLOR_GRADE_KEYS.map(key => {
    const raw = input[key] === undefined ? 0 : input[key];
    const [min, max] = gradeRange(key);
    if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < min || raw > max) throw new Error('색 보정 값이 올바르지 않아요.');
    return [key, original ? 0 : raw];
  }))) as ColorGradeControls;
}

export function hasHsl(settings: ColorGradeControls): boolean {
  'worklet';
  for (const key of HSL_ADJUSTMENTS) if (settings[key] !== 0) return true;
  return false;
}
export function hasSplitTone(settings: ColorGradeControls): boolean {
  'worklet';
  return settings.shadowTint > 0 || settings.highlightTint > 0;
}
export function hasColorGrade(settings: ColorGradeControls): boolean {
  'worklet';
  return hasHsl(settings) || hasSplitTone(settings);
}

/**
 * Positional uniforms after the retro block, in SkSL declaration order:
 * six float3 (hue, saturation, luminance) bands, two float2 (hue, tint) tones, then the balance.
 */
export function colorGradeUniforms(settings: ColorGradeControls): number[] {
  'worklet';
  const values: number[] = [];
  for (const key of COLOR_GRADE_KEYS) {
    const value = settings[key];
    const ranged = key === 'shadowHue' || key === 'highlightHue' || key === 'shadowTint' || key === 'highlightTint' ? value >= 0 && value <= 1 : value >= -1 && value <= 1;
    if (typeof value !== 'number' || !Number.isFinite(value) || !ranged) throw new Error('Invalid colour grade');
    values.push(value);
  }
  return values;
}

/** Split-tone swatches offered in the editor, as hue turns. Any other stored turn still renders. */
export const SPLIT_HUES: readonly { name: string; hue: number }[] = [
  { name: '빨강', hue: 0 }, { name: '주황', hue: 0.08 }, { name: '노랑', hue: 0.15 }, { name: '초록', hue: 0.33 },
  { name: '청록', hue: 0.5 }, { name: '파랑', hue: 0.6 }, { name: '보라', hue: 0.75 }, { name: '분홍', hue: 0.92 },
];
export const HSL_BAND_NAMES: Readonly<Record<HslBand, string>> = {
  red: '빨강', orange: '주황', yellow: '노랑', green: '초록', blue: '파랑', purple: '보라',
};
export const HSL_CHANNEL_NAMES: Readonly<Record<HslChannel, string>> = { Hue: '색조', Saturation: '채도', Luminance: '밝기' };
