import { cameraSettings, cameraSettingsKey, copyCameraSettings } from '../../src/domain/filters/cameraSettings';
import { textureSummary } from '../../src/domain/filters/effectSummary';
import { ADDED_AMOUNTS, NO_RETRO, hasSpatialEffects } from '../../src/domain/filters/retroControls';
import { NO_GRADE } from '../../src/domain/filters/colorGrade';
import { STAMP_COLORS, STAMP_FORMATS, stampChoice, stampText } from '../../src/domain/filters/stampStyle';
import { FILM_EDGE_SKSL } from '../../src/rendering/shaders/filmEdge';
import { RETRO_SKSL } from '../../src/rendering/shaders/retro';
import { SPATIAL_SKSL } from '../../src/rendering/shaders/spatial';

type Settings = ReturnType<typeof cameraSettings>;

// The shader's own cell table, run as JS: its body is ternaries and comparisons only.
function shaderStampCell(): (format: number, i: number) => number {
  const body = /int stampCell\(float format, int i\) \{([\s\S]*?)\n\}/.exec(RETRO_SKSL)?.[1];
  if (!body) throw new Error('stampCell missing');
  return new Function('format', 'i', body) as (format: number, i: number) => number;
}

test('the stamp text matches the cells the shader draws, in each format', () => {
  const cell = shaderStampCell();
  const date = 261030, digits = String(date);
  for (let format = 0; format < STAMP_FORMATS.length; format += 1) {
    const drawn = Array.from({ length: 9 }, (_, i) => {
      const code = cell(format, i);
      return code < 6 ? digits[code] : code === 6 ? '.' : code === 7 ? ' ' : code === 8 ? "'" : '';
    }).join('');
    expect(drawn.trimEnd()).toBe(stampText(date, format));
  }
  expect(STAMP_FORMATS.map(format => format.name)).toEqual([0, 1, 2].map(format => stampText(date, format)));
  expect(stampText(270105, 2)).toBe("01 05 '27");
});

test('the stamp colours in the shader are the ones offered', () => {
  const rgb = [...FILM_EDGE_SKSL.matchAll(/float3\(([\d.]+), ([\d.]+), ([\d.]+)\)/g)].slice(0, 3)
    .map(match => match.slice(1).map(Number));
  expect(rgb).toEqual(STAMP_COLORS.map(color => [...color.rgb]));
});

test('stamp style reads as the original when absent and rejects anything but a listed choice', () => {
  expect(stampChoice(undefined, 3)).toBe(0);
  expect(stampChoice(2, 3)).toBe(2);
  for (const bad of [3, -1, 0.5, '1', null, Number.NaN]) expect(() => stampChoice(bad, 3)).toThrow('날짜 도장');
  const stored: Record<string, unknown> = { ...cameraSettings('retro-digital') };
  delete stored.stampFormat; delete stored.stampColor; delete stored.filmEdge;
  expect(copyCameraSettings(stored as Settings)).toMatchObject({ stampFormat: 0, stampColor: 0, filmEdge: 0 });
  expect(() => copyCameraSettings({ ...cameraSettings('retro-digital'), stampFormat: 3 })).toThrow();
  expect(() => copyCameraSettings({ ...cameraSettings('retro-digital'), stampColor: 1.5 })).toThrow();
  // A different style is a different preview.
  const base = cameraSettings('retro-digital');
  expect(cameraSettingsKey({ ...base, stampColor: 1 })).not.toBe(cameraSettingsKey(base));
  expect(cameraSettingsKey({ ...base, stampFormat: 2 })).not.toBe(cameraSettingsKey(base));
});

test('the film border is an added amount that turns on the spatial pass, drawn last like the other paper', () => {
  expect(ADDED_AMOUNTS).toContain('filmEdge');
  expect(() => copyCameraSettings({ ...cameraSettings('retro-film'), filmEdge: 2 })).toThrow();
  const plain = { ...cameraSettings('light-afternoon'), ...NO_RETRO, ...NO_GRADE, grain: 0, bloom: 0 };
  expect(hasSpatialEffects(plain)).toBe(false);
  expect(hasSpatialEffects({ ...plain, filmEdge: 0.5 })).toBe(true);
  // The stamp style alone draws nothing without the stamp.
  expect(hasSpatialEffects({ ...plain, stampFormat: 1, stampColor: 2 })).toBe(false);
  expect(textureSummary({ ...plain, filmEdge: 0.5 })).toEqual(['필름 테두리 50']);
  // Its three slots close the uniform list, in this order.
  const uniforms = [...SPATIAL_SKSL.matchAll(/uniform float\d? (\w+);/g)].map(match => match[1]);
  expect(uniforms.slice(-4)).toEqual(['directFlash', 'filmEdge', 'stampFormat', 'stampColor']);
  expect(FILM_EDGE_SKSL).toContain('if (filmEdge <= 0.0) return 0.0;');
  // After the slide mount, so the film sits on top; the stamp moves inside the film window.
  expect(SPATIAL_SKSL.indexOf('filmEdgeMask(normalized)')).toBeGreaterThan(SPATIAL_SKSL.indexOf('slideMask(normalized)'));
  expect(SPATIAL_SKSL.indexOf('filmEdgeMask(normalized)')).toBeGreaterThan(SPATIAL_SKSL.indexOf('float3 mixed = mix('));
  expect(SPATIAL_SKSL).toContain('filmEdgeInset()), stampFormat)');
});
