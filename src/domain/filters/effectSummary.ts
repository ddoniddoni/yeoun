import type { CameraSettings } from './cameraSettings';
import { RETRO_AMOUNTS, TONE_ADJUSTMENTS, type RetroAmount, type ToneAdjustment } from './retroControls';
import { hasHsl, hasSplitTone } from './colorGrade';

export type TextureKey = 'grain' | 'bloom' | RetroAmount;
/** One wording for each effect, shared by the adjustment tabs and the result summary. */
export const EFFECT_LABELS: Readonly<Record<'intensity' | TextureKey | ToneAdjustment, string>> = {
  intensity: '강도', brightness: '밝기', contrast: '대비', saturation: '채도', warmth: '온도', grain: '입자', bloom: '빛 번짐', softness: '부드러움', vignette: '비네팅', halation: '붉은 번짐',
  sharpness: '선명도', digitalNoise: '디카 입자', lightLeak: '빛샘', dust: '먼지', aberration: '색 번짐', frame: '테두리', instant: '즉석 사진',
  fisheye: '어안', edgeBlur: '주변 흐림', prism: '프리즘', slide: '슬라이드', directFlash: '직광 플래시', filmEdge: '필름 테두리',
};
const ORDER: readonly TextureKey[] = ['grain', 'bloom', ...RETRO_AMOUNTS];

/** Corrections and colour grading first, then the textures that actually shaped this photo, strongest first. */
export function textureSummary(settings: CameraSettings, limit = 4): string[] {
  if (settings.filterId === 'original' || settings.intensity <= 0) return [];
  const active = ORDER.filter(key => settings[key] > 0).sort((a, b) => settings[b] - settings[a]);
  const tone = TONE_ADJUSTMENTS.filter(key => settings[key] !== 0).map(key => {
    const value = Math.round(settings[key] * 100);
    return `${EFFECT_LABELS[key]} ${value > 0 ? '+' : ''}${value}`;
  });
  const shown = active.slice(0, limit).map(key => `${EFFECT_LABELS[key]} ${Math.round(settings[key] * 100)}`);
  if (hasHsl(settings)) tone.push('HSL');
  if (hasSplitTone(settings)) tone.push('스플릿 톤');
  if (active.length > limit) shown.push(`+${active.length - limit}`);
  if (settings.dateStamp) shown.push('날짜 도장');
  return [...tone, ...shown];
}
