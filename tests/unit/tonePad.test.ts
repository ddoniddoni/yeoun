import { cameraSettings, copyCameraSettings } from '../../src/domain/filters/cameraSettings';
import { PAD_STEP, describePad, nudgePad, padPosition, padTone } from '../../src/domain/filters/tonePad';

test('left-right is warmth and down-up is brightness, clamped at the pad edges', () => {
  expect(padTone(0, 0)).toEqual({ warmth: -1, brightness: 1 });
  expect(padTone(1, 1)).toEqual({ warmth: 1, brightness: -1 });
  expect(padTone(-0.4, 1.7)).toEqual({ warmth: -1, brightness: -1 });
  expect(padTone(0.75, 0.25)).toEqual({ warmth: 0.5, brightness: 0.5 });
  expect(padTone(NaN, NaN)).toEqual({ warmth: 0, brightness: 0 });
});

test('values move in steps of 5, snap to exactly 0 near the centre and never become -0', () => {
  for (let x = 0; x <= 1; x += 0.0137) {
    const { warmth } = padTone(x, 0.5);
    expect(Math.round(warmth / PAD_STEP) * PAD_STEP).toBeCloseTo(warmth, 10);
    expect(warmth).toBe(Math.round(warmth * 100) / 100);
  }
  expect(padTone(0.53, 0.47)).toEqual({ warmth: 0, brightness: 0 });
  expect(Object.is(padTone(0.49, 0.51).warmth, -0)).toBe(false);
  expect(Object.is(padTone(0.49, 0.51).brightness, -0)).toBe(false);
  expect(padTone(0.56, 0.5).warmth).toBe(0.1);
});

test('the knob position round-trips through every stored value, and the result is a valid setting', () => {
  for (let step = -20; step <= 20; step++) {
    const value = step / 20;
    if (Math.abs(value) < 0.08) continue;
    const position = padPosition({ brightness: value, warmth: -value });
    expect(padTone(position.x, position.y)).toEqual({ brightness: value, warmth: -value });
    expect(() => copyCameraSettings({ ...cameraSettings('light-afternoon'), ...padTone(position.x, position.y) })).not.toThrow();
  }
  expect(padPosition({ brightness: 0, warmth: 0 })).toEqual({ x: 0.5, y: 0.5 });
});

test('screen reader steps move one axis by 10 within range, and the value reads in words', () => {
  expect(nudgePad({ brightness: 0.95, warmth: 0 }, 'brightness', 0.1)).toEqual({ brightness: 1, warmth: 0 });
  expect(nudgePad({ brightness: 0, warmth: -0.3 }, 'warmth', 0.1)).toEqual({ brightness: 0, warmth: -0.2 });
  expect(Object.is(nudgePad({ brightness: 0, warmth: -0.1 }, 'warmth', 0.1).warmth, -0)).toBe(false);
  expect(describePad({ brightness: 0, warmth: 0 })).toBe('기본');
  expect(describePad({ brightness: 0.2, warmth: -0.35 })).toBe('밝기 +20 · 온도 -35');
  expect(describePad({ brightness: 0, warmth: 0.5 })).toBe('온도 +50');
});
