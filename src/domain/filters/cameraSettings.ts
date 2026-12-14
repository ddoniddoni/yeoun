import filterSeed from '../../../spec/filters.seed.json';
import type { RenderSettings } from './types';
import { ADDED_AMOUNTS, NO_RETRO, NO_TONE, RETRO_AMOUNTS, TONE_ADJUSTMENTS, type RetroControls, type ToneControls } from './retroControls';
import { isRetainedLook } from './retainedLooks';
import { COLOR_GRADE_KEYS, NO_GRADE, copyColorGrade, type ColorGradeControls } from './colorGrade';
import { STAMP_COLORS, STAMP_FORMATS, stampChoice } from './stampStyle';

export const CAMERA_RENDER_VERSION = 'lut-camera-0.6.0';
export const CAMERA_FILTERS = [
  { id: 'original', name: '원본', caption: '색감 효과 없이' },
  { id: 'light-afternoon', name: '오후 네 시', caption: '금빛 햇살, 맑은 그림자' },
  { id: 'light-milk', name: '우윳빛 아침', caption: '우윳빛 아침빛, 가볍게 뜬 그림자' },
  { id: 'light-spring', name: '봄의 공기', caption: '꽃의 분홍, 싱그러운 연두' },
  { id: 'portrait-clear', name: '맑은 얼굴', caption: '맑은 피부 톤, 또렷한 윤곽' },
  { id: 'portrait-peach', name: '피치 스킨', caption: '은은한 복숭아빛, 차분한 배경' },
  { id: 'food-table', name: '오늘의 식탁', caption: '맛있는 빨강, 신선한 초록' },
  { id: 'food-cafe', name: '크림 라떼', caption: '진한 커피색, 포근한 카페' },
  { id: 'time-summer', name: '여름방학', caption: '청록 바다, 진한 햇살과 입자' },
  { id: 'retro-travel', name: '맑은 여행', caption: '깊은 파랑, 맑고 선명한 여행색' },
  { id: 'retro-rose', name: '로즈 데이', caption: '보송한 로즈빛, 부드러운 민트색' },
  { id: 'time-diary', name: '오래된 일기', caption: '바랜 인화지, 올리브빛 초록' },
  { id: 'retro-film', name: '플래시 필름', caption: '깊은 명암, 자연스러운 색과 거친 입자 · 날짜 도장' },
  { id: 'retro-digital', name: '소프트 디카', caption: '뽀얀 흰빛, 차분한 색과 부드러운 포커스' },
  { id: 'scene-dawn', name: '푸른 새벽', caption: '푸른 공기, 깊고 조용한 명암' },
  { id: 'scene-rain', name: '비 온 뒤', caption: '젖은 청록, 또렷한 노란 포인트' },
  { id: 'time-night', name: '밤의 필름', caption: '호박빛 조명, 깊고 조용한 밤' },
  { id: 'scene-ending', name: '엔딩 크레딧', caption: '청록과 주황, 영화 같은 명암' },
  { id: 'scene-noir', name: '느와르', caption: '깊은 검정, 어둡게 가라앉은 하늘' },
  { id: 'portrait-mono', name: '흑백 편지', caption: '열린 그림자, 부드러운 회색의 인물' },
] as const;
export type CameraFilterId = typeof CAMERA_FILTERS[number]['id'];
/**
 * Looks that overlap another one too closely to earn a place in the list. They stay valid and
 * renderable, so favourites, saved recipes, remembered settings and recovered photos keep working.
 */
export const RETIRED_FILTER_IDS: readonly CameraFilterId[] = ['light-spring', 'portrait-peach', 'scene-rain'];
/** What the strip, the picker and viewfinder swipes offer, in that order. */
export const SELECTABLE_FILTERS = CAMERA_FILTERS.filter(filter => !RETIRED_FILTER_IDS.includes(filter.id));
export function isRetiredFilter(id: CameraFilterId): boolean { return RETIRED_FILTER_IDS.includes(id); }
// Browsing groups describe use cases; seed collections remain stable authoring IDs.
export const CAMERA_COLLECTIONS: readonly { name: string; ids: readonly CameraFilterId[] }[] = [
  { name: '원본', ids: ['original'] },
  { name: '인물', ids: ['light-milk', 'portrait-clear', 'retro-rose'] },
  { name: '푸드', ids: ['food-table', 'food-cafe'] },
  { name: '여행', ids: ['light-afternoon', 'time-summer', 'retro-travel', 'scene-ending'] },
  { name: '레트로', ids: ['time-diary', 'retro-film', 'retro-digital'] },
  { name: '야간', ids: ['scene-dawn', 'time-night'] },
  { name: '흑백', ids: ['scene-noir', 'portrait-mono'] },
];
export type CameraSettings = RenderSettings & RetroControls & ToneControls & ColorGradeControls & Readonly<{
  filterId: CameraFilterId;
  rendererVersion: typeof CAMERA_RENDER_VERSION;
}>;

export function copyCameraSettings(input: CameraSettings): CameraSettings {
  const expectedVersion = input.filterId === 'original' ? '0.1.0-draft'
    : filterSeed.filters.find(filter => filter.id === input.filterId)?.lookVersion;
  if (!CAMERA_FILTERS.some(filter => filter.id === input.filterId) ||
      (input.lookVersion !== expectedVersion && !isRetainedLook(input.filterId, input.lookVersion)) || input.engineVersion !== 'lut-authoring-0.1.0' ||
      input.rendererVersion !== CAMERA_RENDER_VERSION) throw new Error('지원하지 않는 필터 버전이에요.');
  if (!Number.isFinite(input.intensity) || input.intensity < 0 || input.intensity > 1) {
    throw new Error('필터 강도는 0~100%여야 해요.');
  }
  for (const value of [input.grain, input.bloom]) {
    if (!Number.isFinite(value) || value < 0 || value > 1) throw new Error('입자와 빛 번짐은 0~100%여야 해요.');
  }
  // Settings stored before aberration, frame, instant and the lens effects existed have no such fields; they mean 0.
  const amount = (control: typeof RETRO_AMOUNTS[number]) =>
    (input[control] as number | undefined) === undefined && ADDED_AMOUNTS.includes(control) ? 0 : input[control];
  for (const control of RETRO_AMOUNTS) {
    const value = amount(control);
    if (!Number.isFinite(value) || value < 0 || value > 1) throw new Error('질감 효과는 0~100%여야 해요.');
  }
  // Tone corrections were added later too: absent means untouched.
  const tone = Object.fromEntries(TONE_ADJUSTMENTS.map(control => {
    const value = (input[control] as number | undefined) ?? 0;
    if ((input[control] as unknown) === null || !Number.isFinite(value) || value < -1 || value > 1) throw new Error('보정 값은 -100~100이어야 해요.');
    return [control, input.filterId === 'original' ? 0 : value];
  })) as ToneControls;
  const grade = copyColorGrade(input, input.filterId === 'original');
  if (typeof input.dateStamp !== 'boolean') throw new Error('날짜 도장 설정이 올바르지 않아요.');
  const retro: RetroControls = input.filterId === 'original' ? NO_RETRO : {
    vignette: input.vignette, halation: input.halation, sharpness: input.sharpness, softness: input.softness,
    digitalNoise: input.digitalNoise, lightLeak: input.lightLeak, dust: input.dust,
    aberration: amount('aberration'), frame: amount('frame'), instant: amount('instant'),
    fisheye: amount('fisheye'), edgeBlur: amount('edgeBlur'), prism: amount('prism'), slide: amount('slide'), directFlash: amount('directFlash'), filmEdge: amount('filmEdge'), dateStamp: input.dateStamp,
    // Stamp shape and colour came later: absent means the original orange yy.mm.dd.
    stampFormat: stampChoice(input.stampFormat, STAMP_FORMATS.length), stampColor: stampChoice(input.stampColor, STAMP_COLORS.length),
  };
  return Object.freeze({ filterId: input.filterId, lookVersion: input.lookVersion,
    engineVersion: input.engineVersion, rendererVersion: input.rendererVersion,
    ...retro, ...tone, ...grade, intensity: input.filterId === 'original' ? 0 : input.intensity,
    grain: input.filterId === 'original' ? 0 : input.grain, bloom: input.filterId === 'original' ? 0 : input.bloom });
}

export function cameraSettings(filterId: CameraFilterId, intensity?: number): CameraSettings {
  const filter = filterSeed.filters.find(filter => filter.id === filterId);
  const defaults = filter?.defaults;
  return copyCameraSettings({ ...NO_RETRO, ...NO_TONE, ...NO_GRADE, ...defaults, filterId, intensity: intensity ?? defaults?.intensity ?? 0.8,
    grain: defaults?.grain ?? 0, bloom: defaults?.bloom ?? 0,
    lookVersion: filter?.lookVersion ?? '0.1.0-draft', engineVersion: 'lut-authoring-0.1.0', rendererVersion: CAMERA_RENDER_VERSION });
}

export function cameraSettingsKey(settings: CameraSettings): string {
  return `${settings.rendererVersion}/${settings.engineVersion}/${settings.lookVersion}/${settings.filterId}/${settings.intensity}/${settings.grain}/${settings.bloom}/${RETRO_AMOUNTS.map(control => settings[control]).join('/')}/${TONE_ADJUSTMENTS.map(control => settings[control]).join('/')}/${settings.dateStamp}/${COLOR_GRADE_KEYS.map(key => settings[key]).join('/')}/${settings.stampFormat}/${settings.stampColor}`;
}
