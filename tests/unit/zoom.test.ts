import { MAX_USER_ZOOM, ZoomDriver, clampZoom, nextZoomStop, pinchZoom, touchDistance, zoomLabel, zoomRange, type ZoomState } from '../../src/domain/capture/zoom';

test('the offered range starts at the native view and is capped', () => {
  expect(zoomRange(1, 123)).toEqual({ min: 1, max: MAX_USER_ZOOM });
  expect(zoomRange(0.5, 3)).toEqual({ min: 1, max: 3 });
  expect(zoomRange(1, 1)).toBeUndefined();
  expect(zoomRange(NaN, 4)).toBeUndefined();
});

test('zoom is clamped and snapped to 0.05 steps', () => {
  const range = { min: 1, max: 5 };
  expect(clampZoom(0.2, range)).toBe(1);
  expect(clampZoom(9, range)).toBe(5);
  expect(clampZoom(1.524, range)).toBe(1.5);
  expect(clampZoom(1.53, range)).toBe(1.55);
  expect(clampZoom(NaN, range)).toBe(1);
});

test('pinch scales by finger distance; the pill toggles 1× and 2×', () => {
  expect(pinchZoom(1, 100, 250)).toBe(2.5);
  expect(pinchZoom(2, 200, 100)).toBe(1);
  expect(pinchZoom(2, 0, 100)).toBe(2);
  expect(touchDistance({ pageX: 0, pageY: 0 }, { pageX: 3, pageY: 4 })).toBe(5);
  const range = { min: 1, max: 5 };
  expect(nextZoomStop(1, range)).toBe(2);
  expect(nextZoomStop(2, range)).toBe(1);
  expect(nextZoomStop(3.4, range)).toBe(1);
  expect(nextZoomStop(1, { min: 1, max: 1.5 })).toBe(1);
  expect(zoomLabel(1)).toBe('1×');
  expect(zoomLabel(2.5)).toBe('2.5×');
});

test('the driver applies only the latest request and re-applies after reconnect', async () => {
  const states: ZoomState[] = [];
  const calls: number[] = [];
  let release: (() => void) | undefined;
  const port = { range: { min: 1, max: 5 }, set: (value: number) => {
    calls.push(value);
    return new Promise<void>(resolve => { release = resolve; });
  } };
  const driver = new ZoomDriver('back', state => states.push(state));
  driver.request(3);
  expect(states).toHaveLength(0);
  driver.connect(port);
  expect(calls).toEqual([1]);
  driver.request(2); driver.request(3); driver.request(4);
  expect(states[states.length - 1]).toEqual({ deviceId: 'back', value: 4, range: port.range });
  release?.(); await Promise.resolve(); await Promise.resolve();
  expect(calls).toEqual([1, 4]);
  release?.(); await Promise.resolve(); await Promise.resolve();
  driver.disconnect();
  expect(states[states.length - 1]).toEqual({ deviceId: 'back', value: 4, range: undefined });
  driver.connect(port);
  expect(calls).toEqual([1, 4, 4]);
});

test('a refused value falls back to what the camera last accepted', async () => {
  const states: ZoomState[] = [];
  const port = { range: { min: 1, max: 5 }, set: (value: number) => value > 2 ? Promise.reject(new Error('no')) : Promise.resolve() };
  const driver = new ZoomDriver('back', state => states.push(state));
  driver.connect(port);
  await Promise.resolve(); await Promise.resolve();
  driver.request(3);
  for (let i = 0; i < 4; i += 1) await Promise.resolve();
  expect(states[states.length - 1]?.value).toBe(1);
});
