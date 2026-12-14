type Point = readonly [number, number];
const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};
function assertAmount(amount: number) {
  if (!Number.isFinite(amount) || amount < 0 || amount > 1) throw new Error('Lens amount must be 0..1');
}

/** Mirrors fisheyePoint in LENS_SKSL: where an output point of the oriented crop reads from. */
export function fisheyePoint(p: Point, width: number, height: number, amount: number): Point {
  assertAmount(amount);
  if (amount === 0) return [p[0], p[1]];
  const cx = width / 2, cy = height / 2, reach = Math.hypot(cx, cy);
  const qx = (p[0] - cx) / reach, qy = (p[1] - cy) / reach;
  const k = 0.5 * amount, scale = 1 - k + k * (qx * qx + qy * qy);
  return [cx + qx * scale * reach, cy + qy * scale * reach];
}

/** Mirrors lensBase: outer ring radius in crop pixels, 0 in the middle of the frame. */
export function edgeBlurRadius(p: Point, width: number, height: number, amount: number): number {
  assertAmount(amount);
  const reach = Math.hypot(width / 2, height / 2);
  const r = Math.hypot(p[0] - width / 2, p[1] - height / 2) / reach;
  return amount * 0.009 * Math.max(width, height) * smoothstep(0.25, 1, r);
}

/** Mirrors prismLook: the ghost's offset in crop pixels, up and to the right. */
export function prismShift(width: number, height: number, amount: number): Point {
  assertAmount(amount);
  const length = amount * 0.04 * Math.min(width, height);
  return [0.8 * length, -0.6 * length];
}
