// CPU mirror of FLASH_SKSL, for tests and documentation. Colours are linear sRGB 0..1.
type Rgb = readonly [number, number, number];
const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};
const luma = (c: Rgb) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Mirrors flashFalloff: 1 in the middle of the crop, falling towards the edges. */
export function flashFalloff(p: readonly [number, number], width: number, height: number): number {
  const reach = 0.5 * Math.min(width, height);
  const qx = (p[0] - width / 2) / reach, qy = (p[1] - height / 2) / reach;
  return 1 / (1 + 1.2 * (qx * qx + qy * qy));
}

/** Mirrors flashLook. */
export function flashLook(color: Rgb, p: readonly [number, number], width: number, height: number, amount: number): Rgb {
  if (!Number.isFinite(amount) || amount < 0 || amount > 1) throw new Error('Flash amount must be 0..1');
  if (amount === 0) return color;
  const fall = flashFalloff(p, width, height), y = luma(color);
  const reach = smoothstep(0.002, 0.03, y) * (1 - 0.7 * smoothstep(0.4, 0.9, y));
  const tint = [1 + (0.95 - 1) * amount, 1, 1 + (1.07 - 1) * amount];
  let c = color.map((v, i) => (v * (1 - 0.6 * amount) + v ** 0.75 * 1.3 * amount * fall * fall * reach) * tint[i]!) as unknown as [number, number, number];
  const lit = luma(c), flat = 0.5 * amount * smoothstep(0.6, 1, lit);
  c = c.map(v => v + (lit - v) * flat) as unknown as [number, number, number];
  return [clamp01(c[0]), clamp01(c[1]), clamp01(c[2])];
}
