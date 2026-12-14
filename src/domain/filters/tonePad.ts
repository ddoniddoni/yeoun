import type { ToneControls } from './retroControls';

/**
 * A two-axis pad over two existing corrections, like the tone/colour pad of photo styles:
 * left-right is warmth (cool to warm), down-up is brightness (darker to brighter).
 * It adds no render field: the pad and the single sliders edit the same values.
 */
export type PadTone = Pick<ToneControls, 'brightness' | 'warmth'>;
/** Values move in steps of 5 so a drag sends at most 41 distinct values per axis. */
export const PAD_STEP = 0.05;
/** Within this distance of the centre an axis snaps to exactly 0. */
export const PAD_SNAP = 0.08;

function axis(fraction: number): number {
  const raw = Math.min(1, Math.max(-1, (Number.isFinite(fraction) ? fraction : 0.5) * 2 - 1));
  if (Math.abs(raw) < PAD_SNAP) return 0;
  const stepped = Math.round(raw / PAD_STEP) * PAD_STEP;
  return Math.round(stepped * 100) / 100 || 0;
}

/** A point in the pad, as fractions of its width and height from the top-left corner. */
export function padTone(x: number, y: number): PadTone {
  return { warmth: axis(x), brightness: axis(1 - y) };
}

export function padPosition(tone: PadTone): { x: number; y: number } {
  const fraction = (value: number) => (Math.min(1, Math.max(-1, value)) + 1) / 2;
  return { x: fraction(tone.warmth), y: 1 - fraction(tone.brightness) };
}

/** One step from the screen reader's adjust actions: 10, like the single sliders. */
export function nudgePad(tone: PadTone, axisName: keyof PadTone, delta: number): PadTone {
  const value = Math.round(Math.min(1, Math.max(-1, tone[axisName] + delta)) * 100) / 100 || 0;
  return { ...tone, [axisName]: value };
}

export function describePad(tone: PadTone): string {
  if (tone.brightness === 0 && tone.warmth === 0) return '기본';
  const part = (label: string, value: number) => `${label} ${value > 0 ? '+' : ''}${Math.round(value * 100)}`;
  return [tone.brightness !== 0 ? part('밝기', tone.brightness) : '', tone.warmth !== 0 ? part('온도', tone.warmth) : '']
    .filter(Boolean).join(' · ');
}
