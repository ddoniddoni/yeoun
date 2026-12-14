import { cameraSettings } from '../../src/domain/filters/cameraSettings';
import { EFFECT_LABELS, textureSummary } from '../../src/domain/filters/effectSummary';
import { NO_RETRO, RETRO_AMOUNTS, TONE_ADJUSTMENTS } from '../../src/domain/filters/retroControls';

test('every adjustable effect has a label', () => {
  for (const key of ['intensity', 'grain', 'bloom', ...RETRO_AMOUNTS, ...TONE_ADJUSTMENTS] as const) expect(EFFECT_LABELS[key]).toBeTruthy();
});

test('the summary lists active textures strongest first and stays short', () => {
  const base = { ...cameraSettings('time-summer'), ...NO_RETRO, grain: 0, bloom: 0 };
  expect(textureSummary(base)).toEqual([]);
  expect(textureSummary({ ...base, grain: 0.3, vignette: 0.1, dateStamp: true })).toEqual(['입자 30', '비네팅 10', '날짜 도장']);
  expect(textureSummary({ ...base, grain: 0.1, bloom: 0.2, dust: 0.3, frame: 0.4, aberration: 0.5 }, 3))
    .toEqual(['색 번짐 50', '테두리 40', '먼지 30', '+2']);
  expect(textureSummary({ ...base, grain: 0.3, brightness: 0.2, saturation: -1 })).toEqual(['밝기 +20', '채도 -100', '입자 30']);
  expect(textureSummary({ ...base, grain: 0.3, warmth: 0.1, greenHue: -0.2, shadowTint: 0.3 })).toEqual(['온도 +10', 'HSL', '스플릿 톤', '입자 30']);
  // A split-tone colour without strength is not shown.
  expect(textureSummary({ ...base, shadowHue: 0.5, splitBalance: 0.4 })).toEqual([]);
  expect(textureSummary({ ...base, grain: 0.3, intensity: 0 })).toEqual([]);
  expect(textureSummary(cameraSettings('original'))).toEqual([]);
});
