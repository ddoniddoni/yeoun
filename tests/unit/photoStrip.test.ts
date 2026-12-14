import { aspectLabel, captureFraming, parseAspect, shotCount, squareViewfinder } from '../../src/domain/capture/aspect';
import { PHOTO_STRIP_PAPER, photoStripLayout, stripFrame, stripPlacement } from '../../src/rendering/reference/photoStrip';

test('a strip is four shots through the square viewfinder, saved whole and recoverable', () => {
  expect(shotCount('strip')).toBe(4);
  expect(squareViewfinder('strip')).toBe(true); expect(squareViewfinder('1:1')).toBe(true); expect(squareViewfinder('half')).toBe(false);
  expect(captureFraming('strip', false)).toBe('full');
  expect(parseAspect('strip')).toBe('strip');
  expect(aspectLabel('strip')).toBe('네컷');
});

test('four square frames sit one above another on paper, with a deeper foot, within the pixel cap', () => {
  const layout = photoStripLayout({ width: 3024, height: 4032 });
  expect(layout.width * layout.height).toBeLessThanOrEqual(12_000_000);
  const [a, b, , d] = layout.cells;
  expect(a!.width).toBe(a!.height);
  const margin = a!.x, gap = b!.y - (a!.y + a!.height);
  expect(margin).toBe(Math.round(PHOTO_STRIP_PAPER.margin * a!.width));
  expect(gap).toBe(Math.round(PHOTO_STRIP_PAPER.gap * a!.width));
  expect(layout.width).toBe(a!.width + 2 * margin);
  expect(a!.y).toBe(margin);
  // The foot below the last frame is the deepest paper, where the date stamp lands.
  expect(layout.height - (d!.y + d!.height)).toBe(Math.round(PHOTO_STRIP_PAPER.foot * a!.width));
  expect(layout.height - (d!.y + d!.height)).toBeGreaterThan(margin);
  // A small first shot is not upscaled.
  const small = photoStripLayout({ width: 600, height: 800 });
  expect(small.cells[0]!.width).toBe(600);
  expect(() => photoStripLayout({ width: 0, height: 10 })).toThrow();
});

test('each frame is the centred square of its shot, whatever the shot\'s shape or orientation', () => {
  expect(stripFrame({ width: 3024, height: 4032 })).toEqual({ x: 0, y: 504, width: 3024, height: 3024 });
  expect(stripFrame({ width: 4032, height: 3024 })).toEqual({ x: 504, y: 0, width: 3024, height: 3024 });
  // A 16:9 stream: the square of its 3:4 crop, so the frame matches the square viewfinder.
  expect(stripFrame({ width: 1080, height: 1920 })).toEqual({ x: 0, y: 420, width: 1080, height: 1080 });
  const cell = { x: 10, y: 20, width: 500, height: 500 };
  const placed = stripPlacement({ width: 4032, height: 3024 }, cell);
  expect(placed.factor).toBeCloseTo(500 / 3024, 9);
  expect(placed.source).toEqual({ x: 504, y: 0, width: 3024, height: 3024 });
});
