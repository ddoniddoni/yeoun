import type { SkShader } from '@shopify/react-native-skia';
import { cameraSettings } from '../../src/domain/filters/cameraSettings';
import { bindSpatialSource, createSpatialResources } from '../../src/rendering/adapters/spatialEffects';
import { releaseNativeResources } from '../../src/rendering/adapters/lutResources';
import { spatialGeometry } from '../../src/rendering/reference/spatialGeometry';
import { SPATIAL_SKSL } from '../../src/rendering/shaders/spatial';

// Allocation/ownership assertions only: these doubles cannot compile or validate SkSL.
jest.mock('@shopify/react-native-skia', () => ({
  Skia: { RuntimeEffect: { Make: jest.fn() }, Surface: { MakeOffscreen: jest.fn() }, Paint: jest.fn() },
  FilterMode: { Nearest: 0, Linear: 1 }, MipmapMode: { None: 0 }, TileMode: { Clamp: 0 },
}));
const skia = jest.requireMock<{ Skia: {
  RuntimeEffect: { Make: jest.Mock }; Surface: { MakeOffscreen: jest.Mock }; Paint: jest.Mock;
} }>('@shopify/react-native-skia').Skia;
const geometry = spatialGeometry(3024, 4032, [1, 0, 0, 1, 0, 0]);
function setup() {
  const allocated: { dispose: jest.Mock }[] = [];
  const resource = () => { const value = { dispose: jest.fn() }; allocated.push(value); return value; };
  const source = { dispose: jest.fn() } as unknown as SkShader;
  const looked = { dispose: jest.fn() } as unknown as SkShader;
  const draws: jest.Mock[] = [];
  skia.RuntimeEffect.Make.mockImplementation(() => ({ ...resource(), makeShaderWithChildren: jest.fn(resource) }));
  skia.Paint.mockImplementation(() => ({ ...resource(), setShader: jest.fn() }));
  skia.Surface.MakeOffscreen.mockImplementation(() => {
    const drawRect = jest.fn(); draws.push(drawRect);
    return { ...resource(), getCanvas: () => ({ drawRect }), flush: jest.fn(),
      makeImageSnapshot: () => ({ ...resource(), makeShaderOptions: resource }) };
  });
  return { allocated, source, looked, draws };
}
afterEach(() => jest.resetAllMocks());

test.each(['time-summer', 'retro-digital'] as const)('%s bloom with optional soft focus retains only three bounded passes until draw completes', id => {
  const r = setup(); const compiled = createSpatialResources(); const drawing: { dispose(): void }[] = [];
  const final = bindSpatialSource(compiled, r.source, r.looked, cameraSettings(id), geometry, 7, drawing);
  expect(skia.Surface.MakeOffscreen).toHaveBeenCalledTimes(3);
  for (const call of skia.Surface.MakeOffscreen.mock.calls) expect(call).toEqual([384, 512]);
  expect(r.draws.every(draw => draw.mock.calls.length === 1)).toBe(true);
  expect(drawing[drawing.length - 1]).toBe(final);
  for (const item of r.allocated) expect(item.dispose).not.toHaveBeenCalled();
  releaseNativeResources([...compiled.owned, ...drawing]);
  for (const item of r.allocated) expect(item.dispose).toHaveBeenCalledTimes(1);
  expect(r.source.dispose).not.toHaveBeenCalled(); expect(r.looked.dispose).not.toHaveBeenCalled();
});

test('grain only allocates no bloom surface; invalid seed binds nothing', () => {
  const r = setup(); const compiled = createSpatialResources(); const drawing: { dispose(): void }[] = [];
  const settings = { ...cameraSettings('time-summer'), bloom: 0 };
  expect(() => bindSpatialSource(compiled, r.source, r.looked, settings, geometry, NaN, drawing)).toThrow('seed');
  expect(drawing).toHaveLength(0);
  bindSpatialSource(compiled, r.source, r.looked, settings, geometry, 0, drawing);
  expect(skia.Surface.MakeOffscreen).not.toHaveBeenCalled(); expect(drawing).toHaveLength(1);
  releaseNativeResources([...compiled.owned, ...drawing]);
});

test.each([1, 2, 3])('allocation failure in pass %s remains an error and caller can release every partial resource', pass => {
  const r = setup(); const compiled = createSpatialResources(); const drawing: { dispose(): void }[] = [];
  const allocate = skia.Surface.MakeOffscreen.getMockImplementation()!;
  let calls = 0;
  skia.Surface.MakeOffscreen.mockImplementation((...args: unknown[]) => ++calls === pass ? null : allocate(...args));
  try {
    expect(() => bindSpatialSource(compiled, r.source, r.looked, cameraSettings('time-summer'), geometry, 0, drawing)).toThrow('allocation');
  } finally { releaseNativeResources([...compiled.owned, ...drawing]); }
  for (const item of r.allocated) expect(item.dispose).toHaveBeenCalledTimes(1);
});

test('partial shader compilation releases previous effects', () => {
  const r = setup();
  const compile = skia.RuntimeEffect.Make.getMockImplementation()!;
  skia.RuntimeEffect.Make.mockImplementationOnce(compile).mockReturnValueOnce(null);
  expect(() => createSpatialResources()).toThrow('compilation');
  for (const item of r.allocated) expect(item.dispose).toHaveBeenCalledTimes(1);
});

test('halation reuses the same three bounded bloom passes even when bloom is off', () => {
  const r = setup(); const compiled = createSpatialResources(); const drawing: { dispose(): void }[] = [];
  bindSpatialSource(compiled, r.source, r.looked, { ...cameraSettings('retro-film'), bloom: 0 }, geometry, 7, drawing, 261030);
  const uniforms = jest.mocked(compiled.composite.makeShaderWithChildren).mock.calls[0]![0];
  expect(uniforms.slice(14, 16)).toEqual([800, 0.075]);
  // The date stamp precedes the 23 colour-grade, 3 lens, 1 mount, 1 flash and 3 film-edge slots.
  expect(uniforms.slice(-33, -31)).toEqual([1, 261030]);
  expect(skia.Surface.MakeOffscreen).toHaveBeenCalledTimes(3);
  releaseNativeResources([...compiled.owned, ...drawing]);
  for (const resource of r.allocated) expect(resource.dispose).toHaveBeenCalledTimes(1);
});

test('soft focus and overlay effects allocate no extra surface and forward the captured date as a scalar', () => {
  const r = setup(); const compiled = createSpatialResources(); const drawing: { dispose(): void }[] = [];
  const settings = { ...cameraSettings('retro-digital'), intensity: 0.9, grain: 0, bloom: 0,
    vignette: 0.04, sharpness: 0, softness: 0.72, digitalNoise: 0, dateStamp: true, lightLeak: 0.4, dust: 0.3, instant: 0.6 };
  expect(() => bindSpatialSource(compiled, r.source, r.looked, settings, geometry, 7, drawing, 0)).toThrow('date');
  expect(drawing).toHaveLength(0);
  bindSpatialSource(compiled, r.source, r.looked, settings, geometry, 7, drawing, 261029);
  expect(skia.Surface.MakeOffscreen).not.toHaveBeenCalled();
  expect(compiled.composite.makeShaderWithChildren).toHaveBeenCalledWith([
    ...geometry.forward, 3024, 4032, 384 / 3024, 512 / 4032, 0.9, 0, 0, 7, 1600, 0.04,
    0.04, 0, 0, 0.72, 0, 0.4, 0.3, 0, 0, 0.6, 0, 0, 0, 0, 1, 261029,
    ...Array<number>(23 + 3 + 1 + 1 + 3).fill(0),
  ], [r.source, r.looked, r.looked]);
  // Uniforms are positional: one value per declared float slot, in declaration order.
  const slots = [...SPATIAL_SKSL.matchAll(/uniform float(\d)? \w+/g)].reduce((sum, [, size]) => sum + Number(size ?? 1), 0);
  expect(jest.mocked(compiled.composite.makeShaderWithChildren).mock.calls[0]![0]).toHaveLength(slots);
  expect(SPATIAL_SKSL.indexOf('uniform float instant;')).toBeGreaterThan(SPATIAL_SKSL.indexOf('uniform float frame;'));
  expect(SPATIAL_SKSL.indexOf('uniform float instant;')).toBeLessThan(SPATIAL_SKSL.indexOf('uniform float brightness;'));
  releaseNativeResources([...compiled.owned, ...drawing]);
});

test('softness is validated before allocation, including missing settings from an older renderer', () => {
  const r = setup(); const compiled = createSpatialResources(); const drawing: { dispose(): void }[] = [];
  for (const softness of [NaN, Infinity, -0.1, 1.1, undefined]) {
    const settings = { ...cameraSettings('retro-digital'), softness };
    expect(() => bindSpatialSource(compiled, r.source, r.looked,
      settings as ReturnType<typeof cameraSettings>, geometry, 7, drawing)).toThrow('strength');
  }
  expect(drawing).toHaveLength(0);
  expect(skia.Surface.MakeOffscreen).not.toHaveBeenCalled();
  releaseNativeResources(compiled.owned);
});
