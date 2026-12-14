import type { Rgb } from '../../domain/filters/types';
import type { RetroControls, ToneControls } from '../../domain/filters/retroControls';
import { assertGrainSeed } from '../../domain/filters/grainSeed';
import { assertRange, assertRgbRange, clamp01, encodedLuma, smoothstep } from './color';

// Synthetic CPU reference only. Production camera pixels never pass through JS.
export function retroHash(x: number, y: number, seed: number, salt: number): number {
  assertGrainSeed(seed);
  const mod = (value: number, divisor: number) => value - divisor * Math.floor(value / divisor);
  let h = mod(mod(Math.floor(x), 1600) + mod(Math.floor(y), 1600) * 131 + seed * 17 + salt * 43, 4093);
  const h2 = h * h % 4093;
  const h4 = h2 * h2 % 4093;
  h = h4 * h % 4093;
  return ((h * 109 + 1021) % 4093) / 4092;
}

export function sharpenLinear(center: Rgb, neighborAverage: Rgb, amount: number): Rgb {
  assertRgbRange(center); assertRgbRange(neighborAverage); assertRange(amount, 0, 1, 'Sharpness');
  const channel = (i: 0 | 1 | 2) => clamp01(center[i] + (center[i] - neighborAverage[i]) * amount * 1.5);
  return [channel(0), channel(1), channel(2)];
}

/** Averages are from the unsharpened LUT, in linear light; detail is the sharpened center. */
export function softenLinear(center: Rgb, axisAverage: Rgb, diagonalAverage: Rgb, detail: Rgb, amount: number): Rgb {
  for (const value of [center, axisAverage, diagonalAverage, detail]) assertRgbRange(value);
  assertRange(amount, 0, 1, 'Softness');
  const channel = (i: 0 | 1 | 2) => detail[i] * (1 - amount) +
    (center[i] * 0.25 + axisAverage[i] * 0.5 + diagonalAverage[i] * 0.25) * amount;
  return [channel(0), channel(1), channel(2)];
}

export function halationLinear(center: Rgb, blurredBright: Rgb, amount: number): Rgb {
  assertRgbRange(center); assertRgbRange(blurredBright); assertRange(amount, 0, 1, 'Halation');
  const luminance = encodedLuma(center);
  const edge = Math.max(0, encodedLuma(blurredBright) - luminance * smoothstep(0.65, 0.95, luminance));
  return [clamp01(center[0] + edge * amount * 0.9), clamp01(center[1] + edge * amount * 0.14),
    clamp01(center[2] + edge * amount * 0.025)];
}

/** Linear-light part of the tone corrections. Mirrors toneLinear. */
export function toneLinear(input: Rgb, tone: Pick<ToneControls, 'brightness' | 'warmth'>): Rgb {
  assertRgbRange(input); assertRange(tone.brightness, -1, 1, 'Brightness'); assertRange(tone.warmth, -1, 1, 'Warmth');
  if (tone.brightness === 0 && tone.warmth === 0) return [...input];
  const gains = [1 + 0.1 * tone.warmth, 1, 1 - 0.1 * tone.warmth] as const;
  const scale = 2 ** (0.7 * tone.brightness) / (gains[0] * 0.2126 + gains[1] * 0.7152 + gains[2] * 0.0722);
  return [clamp01(input[0] * gains[0] * scale), clamp01(input[1] * gains[1] * scale), clamp01(input[2] * gains[2] * scale)];
}

/** Encoded part of the tone corrections. Mirrors toneEncoded. */
export function toneEncoded(input: Rgb, tone: Pick<ToneControls, 'contrast' | 'saturation'>): Rgb {
  assertRgbRange(input); assertRange(tone.contrast, -1, 1, 'Contrast'); assertRange(tone.saturation, -1, 1, 'Saturation');
  let color: Rgb = [...input];
  if (tone.contrast !== 0) {
    const pivot = (v: number) => clamp01((v - 0.5) * (1 + 0.5 * tone.contrast) + 0.5);
    color = [pivot(color[0]), pivot(color[1]), pivot(color[2])];
  }
  if (tone.saturation !== 0) {
    const y = encodedLuma(color);
    const mix = (v: number) => clamp01(y + (v - y) * (1 + tone.saturation));
    color = [mix(color[0]), mix(color[1]), mix(color[2])];
  }
  return color;
}

/** Where red is read from, in oriented crop pixels; blue uses the mirrored point. Mirrors fringeLook. */
export function aberrationOffset(x: number, y: number, width: number, height: number, amount: number): [number, number] {
  if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) throw new Error('Invalid retro geometry');
  assertRange(amount, 0, 1, 'Aberration');
  return [(x - width / 2) * amount * 0.008, (y - height / 2) * amount * 0.008];
}

/** Paper border coverage 0..1 at an oriented crop pixel. Mirrors frameMask. */
export function frameCoverage(x: number, y: number, width: number, height: number, amount: number): number {
  if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) throw new Error('Invalid retro geometry');
  assertRange(amount, 0, 1, 'Frame');
  if (amount <= 0) return 0;
  const border = amount * 0.06 * Math.min(width, height);
  const aa = Math.max(1, Math.max(width, height) / 1600);
  return 1 - smoothstep(border - aa, border + aa, Math.min(x, width - x, y, height - y));
}

/** Instant-print paper margins [side, top, bottom] in oriented crop pixels. Mirrors instantMargins. */
export function instantMargins(width: number, height: number, amount: number): [number, number, number] {
  if (![width, height].every(Number.isFinite) || width <= 0 || height <= 0) throw new Error('Invalid retro geometry');
  assertRange(amount, 0, 1, 'Instant');
  const short = amount * Math.min(width, height);
  return [short * 0.05, short * 0.065, short * 0.24];
}

/** Instant-print paper coverage 0..1 at an oriented crop pixel. Mirrors instantMask. */
export function instantCoverage(x: number, y: number, width: number, height: number, amount: number): number {
  if (![x, y].every(Number.isFinite)) throw new Error('Invalid retro geometry');
  const [side, top, bottom] = instantMargins(width, height, amount);
  if (amount <= 0) return 0;
  const aa = Math.max(1, Math.max(width, height) / 1600);
  return 1 - smoothstep(-aa, aa, Math.min(x - side, width - x - side, y - top, height - y - bottom));
}

/** How far the date stamp moves in from the bottom-right corner. Mirrors stampInset. */
export function stampInset(width: number, height: number, frame: number, instant: number): [number, number] {
  assertRange(frame, 0, 1, 'Frame');
  const border = frame * 0.06 * Math.min(width, height);
  const [side, , bottom] = instantMargins(width, height, instant);
  return [Math.max(border, side), Math.max(border, bottom)];
}

/** Encoded RGB after grain, before date stamp and the single master mix. */
export function applyRetroSample(input: Rgb, settings: RetroControls,
  x: number, y: number, width: number, height: number, seed: number): Rgb {
  assertRgbRange(input); assertGrainSeed(seed);
  if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) throw new Error('Invalid retro geometry');
  for (const value of [settings.digitalNoise, settings.vignette, settings.lightLeak, settings.dust]) assertRange(value, 0, 1, 'Retro amount');
  let color: Rgb = [...input];
  const longest = Math.max(width, height), u = x / width, v = y / height;
  if (settings.digitalNoise > 0) {
    const shadow = 0.25 + 0.75 * (1 - encodedLuma(color));
    const channel = (i: 0 | 1 | 2) => color[i] + (retroHash(x * 1600 / longest, y * 1600 / longest, seed, i + 1) * 2 - 1) *
      0.055 * settings.digitalNoise * shadow * Math.min(1, longest / 1600);
    color = [channel(0), channel(1), channel(2)];
  }
  if (settings.vignette > 0) {
    const factor = 1 - 0.55 * settings.vignette * smoothstep(0.2, 1.6, (2 * u - 1) ** 2 + (2 * v - 1) ** 2);
    color = [color[0] * factor, color[1] * factor, color[2] * factor];
  }
  if (settings.lightLeak > 0) {
    const side = seed % 2 < 1 ? u : 1 - u;
    const center = 0.2 + 0.6 * (seed % 17) / 16;
    const leak = Math.exp(-side * 9) * Math.exp(-(((v - center) * 1.7) ** 2)) * settings.lightLeak * 0.7;
    color = [1 - (1 - clamp01(color[0])) * (1 - leak), 1 - (1 - clamp01(color[1])) * (1 - 0.27 * leak),
      1 - (1 - clamp01(color[2])) * (1 - 0.055 * leak)];
  }
  if (settings.dust > 0) {
    const gx = x / longest * 64, gy = y / longest * 64;
    const cx = Math.floor(gx), cy = Math.floor(gy);
    const hash = (salt: number) => retroHash(cx, cy, seed, salt);
    const centerX = hash(5) * 0.6 + 0.2, centerY = hash(6) * 0.6 + 0.2;
    const radius = 0.035 + 0.055 * hash(7), aa = Math.max(0.003, 64 / longest);
    const fleck = (1 - smoothstep(radius, radius + aa, Math.hypot(gx - cx - centerX, gy - cy - centerY))) *
      (hash(4) >= 0.965 ? 1 : 0) * settings.dust * 0.65;
    const target = hash(8) >= 0.5 ? 1 : 0;
    color = [color[0] * (1 - fleck) + target * fleck, color[1] * (1 - fleck) + target * fleck,
      color[2] * (1 - fleck) + target * fleck];
  }
  return [clamp01(color[0]), clamp01(color[1]), clamp01(color[2])];
}
