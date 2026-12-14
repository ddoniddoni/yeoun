import { cameraSettings, copyCameraSettings } from '../../src/domain/filters/cameraSettings';
import { textureSummary } from '../../src/domain/filters/effectSummary';
import { ADDED_AMOUNTS, NO_RETRO, hasSpatialEffects } from '../../src/domain/filters/retroControls';
import { NO_GRADE } from '../../src/domain/filters/colorGrade';
import { flashFalloff, flashLook } from '../../src/rendering/reference/directFlash';
import { FLASH_SKSL } from '../../src/rendering/shaders/directFlash';
import { SPATIAL_SKSL } from '../../src/rendering/shaders/spatial';

type Settings = ReturnType<typeof cameraSettings>;
const luma = (c: readonly number[]) => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
const [w, h] = [3000, 4000];
const centre = [1500, 2000] as const, corner = [0, 0] as const;

test('the flash lights the middle and falls off fast towards the corners', () => {
  expect(flashFalloff(centre, w, h)).toBe(1);
  expect(flashFalloff([3000, 2000], w, h)).toBeCloseTo(1 / 2.2, 6);
  expect(flashFalloff(corner, w, h)).toBeLessThan(0.25);
  const skin = [0.2, 0.12, 0.08] as const;
  // About +1.2 stops on a mid-tone in the middle, darker than before in the corner.
  expect(luma(flashLook(skin, centre, w, h, 1)) / luma(skin)).toBeGreaterThan(2);
  expect(luma(flashLook(skin, corner, w, h, 1))).toBeLessThan(luma(skin) * 0.6);
  // The middle is lit flatter: a shadow gains more than a highlight beside it.
  const shadow = [0.04, 0.03, 0.02] as const, lit = [0.3, 0.22, 0.16] as const;
  expect(luma(flashLook(shadow, centre, w, h, 1)) / luma(shadow)).toBeGreaterThan(luma(flashLook(lit, centre, w, h, 1)) / luma(lit));
});

test('an unlit black backdrop sinks, a sunlit sky gets little flash, and the light is cool', () => {
  const black = [0.002, 0.002, 0.002] as const;
  expect(luma(flashLook(black, centre, w, h, 1))).toBeLessThan(luma(black));
  const sky = [0.6, 0.75, 0.9] as const;
  expect(luma(flashLook(sky, centre, w, h, 1)) / luma(sky)).toBeLessThan(1.5);
  const grey = flashLook([0.2, 0.2, 0.2], centre, w, h, 1);
  expect(grey[2]).toBeGreaterThan(grey[0]);
  expect(flashLook([0.3, 0.2, 0.1], [10, 20], w, h, 0)).toEqual([0.3, 0.2, 0.1]);
  expect(() => flashLook(black, centre, w, h, 1.2)).toThrow();
});

test('the flash amount reads as off when absent, turns on the spatial pass and precedes the film-edge slots', () => {
  expect(ADDED_AMOUNTS).toContain('directFlash');
  const stored: Record<string, unknown> = { ...cameraSettings('retro-film') };
  delete stored.directFlash;
  expect(copyCameraSettings(stored as Settings)).toMatchObject({ directFlash: 0 });
  expect(() => copyCameraSettings({ ...cameraSettings('retro-film'), directFlash: 2 })).toThrow();
  const plain = { ...cameraSettings('light-afternoon'), ...NO_RETRO, ...NO_GRADE, grain: 0, bloom: 0 };
  expect(hasSpatialEffects(plain)).toBe(false);
  expect(hasSpatialEffects({ ...plain, directFlash: 0.4 })).toBe(true);
  expect(textureSummary({ ...plain, directFlash: 0.4 })).toEqual(['직광 플래시 40']);
  expect(SPATIAL_SKSL.indexOf('uniform float filmEdge;')).toBeGreaterThan(SPATIAL_SKSL.indexOf('uniform float directFlash;'));
  // Scene light: applied to the photo at the lens position, before halation, bloom and the paper borders.
  expect(SPATIAL_SKSL).toContain('float3 linear = flashLook(toneLinear(');
  expect(SPATIAL_SKSL.indexOf('flashLook(toneLinear(')).toBeLessThan(SPATIAL_SKSL.indexOf('if (halation > 0.0)'));
  expect(FLASH_SKSL).toContain('if (directFlash <= 0.0) return color;');
});
