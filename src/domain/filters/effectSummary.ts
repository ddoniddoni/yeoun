import type { CameraSettings } from './cameraSettings';
import { RETRO_AMOUNTS, type RetroAmount } from './retroControls';

export type TextureKey = 'grain' | 'bloom' | RetroAmount;
/** One wording for each effect, shared by the adjustment tabs and the result summary. */
export const EFFECT_LABELS: Readonly<Record<'intensity' | TextureKey, string>> = {
  intensity: '강도', grain: '입자', bloom: '빛 번짐', softness: '부드러움', vignette: '비네팅', halation: '붉은 번짐',
  sharpness: '선명도', digitalNoise: '디카 입자', lightLeak: '빛샘', dust: '먼지', aberration: '색 번짐', frame: '테두리',
};
const ORDER: readonly TextureKey[] = ['grain', 'bloom', ...RETRO_AMOUNTS];

/** The textures that actually shaped this photo, strongest first, as short labels with percentages. */
export function textureSummary(settings: CameraSettings, limit = 4): string[] {
  if (settings.filterId === 'original' || settings.intensity <= 0) return [];
  const active = ORDER.filter(key => settings[key] > 0).sort((a, b) => settings[b] - settings[a]);
  const shown = active.slice(0, limit).map(key => `${EFFECT_LABELS[key]} ${Math.round(settings[key] * 100)}`);
  if (active.length > limit) shown.push(`+${active.length - limit}`);
  if (settings.dateStamp) shown.push('날짜 도장');
  return shown;
}
