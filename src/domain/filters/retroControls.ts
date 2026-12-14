import { hasColorGrade, type ColorGradeControls } from './colorGrade.ts';
export const RETRO_AMOUNTS = ['vignette', 'halation', 'sharpness', 'softness', 'digitalNoise', 'lightLeak', 'dust', 'aberration', 'frame', 'instant', 'fisheye', 'edgeBlur', 'prism', 'slide', 'directFlash', 'filmEdge'] as const;
/** Added without a renderer version change: at 0 they leave every earlier setting's output untouched. */
export const ADDED_AMOUNTS: readonly RetroAmount[] = ['aberration', 'frame', 'instant', 'fisheye', 'edgeBlur', 'prism', 'slide', 'directFlash', 'filmEdge'];
export type RetroAmount = typeof RETRO_AMOUNTS[number];
/** stampFormat and stampColor pick from STAMP_FORMATS and STAMP_COLORS (stampStyle.ts); 0 is the original stamp. */
export type RetroControls = Readonly<Record<RetroAmount, number> & { dateStamp: boolean; stampFormat: number; stampColor: number }>;
export const NO_RETRO: RetroControls = {
  vignette: 0, halation: 0, sharpness: 0, softness: 0, digitalNoise: 0, lightLeak: 0, dust: 0, aberration: 0, frame: 0, instant: 0, fisheye: 0, edgeBlur: 0, prism: 0, slide: 0, directFlash: 0, filmEdge: 0, dateStamp: false, stampFormat: 0, stampColor: 0,
};

/** Signed corrections, -1..1 with 0 meaning untouched. Like the textures they shape the styled photo before the master mix. */
export const TONE_ADJUSTMENTS = ['brightness', 'contrast', 'saturation', 'warmth'] as const;
export type ToneAdjustment = typeof TONE_ADJUSTMENTS[number];
export type ToneControls = Readonly<Record<ToneAdjustment, number>>;
export const NO_TONE: ToneControls = { brightness: 0, contrast: 0, saturation: 0, warmth: 0 };

/** Six decimal digits, captured in local calendar time before any async work. */
export function localStampDate(date = new Date()): number {
  if (!Number.isFinite(date.getTime())) throw new Error('Invalid stamp date');
  return (date.getFullYear() % 100) * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
}

export function assertStampDate(value: number): void {
  'worklet';
  const year = Math.floor(value / 10000);
  const month = Math.floor(value / 100) % 100;
  const day = value % 100;
  const days = month === 2 ? (year % 4 === 0 ? 29 : 28) : [4, 6, 9, 11].includes(month) ? 30 : 31;
  if (!Number.isInteger(value) || value < 101 || value > 991231 || month < 1 || month > 12 || day < 1 || day > days) {
    throw new Error('Invalid stamp date');
  }
}

export function hasSpatialEffects(settings: RetroControls & ToneControls & ColorGradeControls & { grain: number; bloom: number }): boolean {
  'worklet';
  return settings.grain > 0 || settings.bloom > 0 || settings.dateStamp ||
    settings.vignette > 0 || settings.halation > 0 || settings.sharpness > 0 || settings.softness > 0 ||
    settings.digitalNoise > 0 || settings.lightLeak > 0 || settings.dust > 0 || settings.aberration > 0 || settings.frame > 0 || settings.instant > 0 ||
    settings.fisheye > 0 || settings.edgeBlur > 0 || settings.prism > 0 || settings.slide > 0 || settings.directFlash > 0 || settings.filmEdge > 0 ||
    settings.brightness !== 0 || settings.contrast !== 0 || settings.saturation !== 0 || settings.warmth !== 0 ||
    hasColorGrade(settings);
}
