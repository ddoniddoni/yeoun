import { coverPlacement, screenBlend } from '../../src/rendering/reference/exposureBlend';

test('the second shot covers the first frame, centred, without stretching', () => {
  expect(coverPlacement(4032, 3024, 4032, 3024)).toEqual({ scale: 1, x: 0, y: 0 });
  // A smaller front-camera shot is scaled up to cover; the overflow is split evenly.
  const front = coverPlacement(4032, 3024, 3088, 2316);
  expect(front.scale).toBeCloseTo(4032 / 3088);
  expect(front.x).toBeCloseTo(0); expect(front.y).toBeCloseTo((3024 - 2316 * front.scale) / 2);
  // A portrait second shot over a landscape first is cropped top and bottom.
  const portrait = coverPlacement(4032, 3024, 3024, 4032);
  expect(portrait.scale).toBeCloseTo(4032 / 3024);
  expect(portrait.x).toBeCloseTo(0); expect(portrait.y).toBeLessThan(0);
  expect(() => coverPlacement(4032, 3024, 0, 3024)).toThrow();
});

test('screen keeps black transparent, white white, and never darkens either shot', () => {
  expect(screenBlend(0, 0.4)).toBe(0.4);
  expect(screenBlend(1, 0.2)).toBe(1);
  expect(screenBlend(0.5, 0.5)).toBe(0.75);
  for (const a of [0, 0.25, 0.5, 0.75, 1]) for (const b of [0, 0.3, 0.6, 1]) {
    expect(screenBlend(a, b)).toBeGreaterThanOrEqual(Math.max(a, b));
    expect(screenBlend(a, b)).toBe(screenBlend(b, a));
  }
  expect(() => screenBlend(1.1, 0)).toThrow();
});
