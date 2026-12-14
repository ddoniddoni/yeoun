import { CAMERA_RENDER_VERSION, copyCameraSettings, type CameraFilterId, type CameraSettings } from '../filters/cameraSettings';
import { NO_GRADE } from '../filters/colorGrade';
import { NO_RETRO, NO_TONE } from '../filters/retroControls';
import { recipeName } from './recipe';

/**
 * A look as text that can travel in any message: the recipe name and its settings, nothing else (no
 * photo, date, seed, flash or exposure). No server is involved; the person sends it with the system
 * share sheet and the other side pastes it back. Format: `LOOK1.<base64url JSON>.<checksum>`.
 *
 * Both tables are append-only: an index, once published in a code, keeps its meaning forever.
 */
export const LOOK_CODE_PREFIX = 'LOOK1';
export const LOOK_CODE_LIMIT = 4096;
export const CODE_FILTERS: readonly CameraFilterId[] = [
  'original', 'light-afternoon', 'light-milk', 'light-spring', 'portrait-clear', 'portrait-peach', 'food-table',
  'food-cafe', 'time-summer', 'retro-travel', 'retro-rose', 'time-diary', 'retro-film', 'retro-digital', 'scene-dawn',
  'scene-rain', 'time-night', 'scene-ending', 'scene-noir', 'portrait-mono',
];
export const CODE_FIELDS = [
  'intensity', 'grain', 'bloom',
  'vignette', 'halation', 'sharpness', 'softness', 'digitalNoise', 'lightLeak', 'dust', 'aberration', 'frame', 'instant',
  'fisheye', 'edgeBlur', 'prism', 'slide', 'directFlash',
  'brightness', 'contrast', 'saturation', 'warmth',
  'redHue', 'redSaturation', 'redLuminance', 'orangeHue', 'orangeSaturation', 'orangeLuminance',
  'yellowHue', 'yellowSaturation', 'yellowLuminance', 'greenHue', 'greenSaturation', 'greenLuminance',
  'blueHue', 'blueSaturation', 'blueLuminance', 'purpleHue', 'purpleSaturation', 'purpleLuminance',
  'shadowHue', 'shadowTint', 'highlightHue', 'highlightTint', 'splitBalance',
  'dateStamp',
  'filmEdge', 'stampFormat', 'stampColor',
] as const;
type CodeField = typeof CODE_FIELDS[number];

export const LOOK_CODE_ERRORS = {
  missing: '코드를 찾지 못했어요. 받은 메시지 전체나 LOOK1로 시작하는 코드를 붙여 넣어 주세요',
  damaged: '코드가 잘렸거나 바뀌었어요. 받은 코드를 처음부터 끝까지 다시 복사해 주세요',
  version: '이 색감은 다른 버전의 앱에서 만들어졌어요. 앱을 업데이트하거나 보낸 사람에게 다시 받아 주세요',
} as const;
export class LookCodeError extends Error {}

// UTF-8 and base64url by hand: the same bytes on Hermes, Node and every Android/iOS version.
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
function utf8(text: string): number[] {
  const bytes: number[] = [];
  for (const character of text) {
    const point = character.codePointAt(0)!;
    if (point < 0x80) bytes.push(point);
    else if (point < 0x800) bytes.push(0xc0 | point >> 6, 0x80 | point & 63);
    else if (point < 0x10000) bytes.push(0xe0 | point >> 12, 0x80 | point >> 6 & 63, 0x80 | point & 63);
    else bytes.push(0xf0 | point >> 18, 0x80 | point >> 12 & 63, 0x80 | point >> 6 & 63, 0x80 | point & 63);
  }
  return bytes;
}
function fromUtf8(bytes: readonly number[]): string {
  let text = '';
  for (let i = 0; i < bytes.length;) {
    const first = bytes[i]!;
    const length = first < 0x80 ? 1 : first >> 5 === 6 ? 2 : first >> 4 === 14 ? 3 : first >> 3 === 30 ? 4 : 0;
    if (!length || i + length > bytes.length) throw new LookCodeError(LOOK_CODE_ERRORS.damaged);
    let point = length === 1 ? first : first & (0xff >> (length + 1));
    for (let k = 1; k < length; k++) {
      const next = bytes[i + k]!;
      if (next >> 6 !== 2) throw new LookCodeError(LOOK_CODE_ERRORS.damaged);
      point = point << 6 | next & 63;
    }
    text += String.fromCodePoint(point);
    i += length;
  }
  return text;
}
function toBase64Url(bytes: readonly number[]): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = bytes[i]! << 16 | (bytes[i + 1] ?? 0) << 8 | (bytes[i + 2] ?? 0);
    const chars = [n >> 18 & 63, n >> 12 & 63, n >> 6 & 63, n & 63].map(index => ALPHABET[index]);
    out += chars.slice(0, Math.min(4, bytes.length - i + 1)).join('');
  }
  return out;
}
function fromBase64Url(text: string): number[] {
  if (text.length % 4 === 1) throw new LookCodeError(LOOK_CODE_ERRORS.damaged);
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i += 4) {
    const chunk = text.slice(i, i + 4);
    const values = [...chunk].map(character => ALPHABET.indexOf(character));
    if (values.some(value => value < 0)) throw new LookCodeError(LOOK_CODE_ERRORS.damaged);
    const n = (values[0] ?? 0) << 18 | (values[1] ?? 0) << 12 | (values[2] ?? 0) << 6 | (values[3] ?? 0);
    bytes.push(n >> 16 & 255);
    if (chunk.length > 2) bytes.push(n >> 8 & 255);
    if (chunk.length > 3) bytes.push(n & 255);
  }
  return bytes;
}
/** FNV-1a over the body: catches a truncated or mistyped code; not a signature. */
function checksum(body: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < body.length; i++) { hash ^= body.charCodeAt(i); hash = Math.imul(hash, 0x01000193) >>> 0; }
  return hash.toString(36);
}

const neutral = (filterId: CameraFilterId, lookVersion: string, engineVersion: string, rendererVersion: string) => ({
  ...NO_RETRO, ...NO_TONE, ...NO_GRADE, intensity: 0, grain: 0, bloom: 0, dateStamp: false,
  filterId, lookVersion, engineVersion, rendererVersion,
}) as unknown as CameraSettings;

/** Only values that differ from zero travel, so a typical code stays a short line. */
export function encodeLookCode(name: string, settings: CameraSettings): string {
  const clean = copyCameraSettings(settings), cleanName = recipeName(name);
  const filter = CODE_FILTERS.indexOf(clean.filterId);
  if (filter < 0) throw new Error('LOOK_CODE_FILTER');
  const values: [number, number][] = [];
  CODE_FIELDS.forEach((field, index) => {
    const value = field === 'dateStamp' ? (clean.dateStamp ? 1 : 0) : clean[field];
    if (value !== 0) values.push([index, value]);
  });
  const body = toBase64Url(utf8(JSON.stringify({ n: cleanName, f: filter, l: clean.lookVersion, e: clean.engineVersion,
    r: clean.rendererVersion, d: values })));
  return `${LOOK_CODE_PREFIX}.${body}.${checksum(body)}`;
}

/** The text a person sends: a readable line, the code, and where to paste it. */
export function lookShareMessage(name: string, code: string): string {
  return `색감 「${name}」\n${code}\n앱의 나의 색감 › 코드로 가져오기에 붙여 넣으면 열 수 있어요.`;
}

/** Reads the first code in any pasted text. Every field is checked; anything unexpected is refused. */
export function decodeLookCode(text: string): { name: string; settings: CameraSettings } {
  if (typeof text !== 'string') throw new LookCodeError(LOOK_CODE_ERRORS.missing);
  const match = /LOOK1\.([A-Za-z0-9_-]+)\.([0-9a-z]{1,8})/.exec(text.slice(0, LOOK_CODE_LIMIT * 2));
  if (!match) throw new LookCodeError(LOOK_CODE_ERRORS.missing);
  const [, body, sum] = match as unknown as [string, string, string];
  if (body.length > LOOK_CODE_LIMIT || checksum(body) !== sum) throw new LookCodeError(LOOK_CODE_ERRORS.damaged);
  let data: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(fromUtf8(fromBase64Url(body)));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('shape');
    data = parsed as Record<string, unknown>;
  } catch { throw new LookCodeError(LOOK_CODE_ERRORS.damaged); }
  const { n, f, l, e, r, d } = data;
  if (typeof n !== 'string' || typeof l !== 'string' || typeof e !== 'string' || typeof r !== 'string' ||
    l.length > 64 || e.length > 64 || r.length > 64 || !Number.isInteger(f) || !Array.isArray(d) || d.length > CODE_FIELDS.length) {
    throw new LookCodeError(LOOK_CODE_ERRORS.damaged);
  }
  const filterId = CODE_FILTERS[f as number];
  // A code from an app with fields or filters this one does not know is from a newer version.
  if (!filterId || r !== CAMERA_RENDER_VERSION) throw new LookCodeError(LOOK_CODE_ERRORS.version);
  const settings: Record<string, unknown> = { ...neutral(filterId, l, e, r) };
  const seen = new Set<number>();
  for (const entry of d as unknown[]) {
    if (!Array.isArray(entry) || entry.length !== 2 || !Number.isInteger(entry[0]) || typeof entry[1] !== 'number' ||
      !Number.isFinite(entry[1]) || seen.has(entry[0] as number)) throw new LookCodeError(LOOK_CODE_ERRORS.damaged);
    const field = CODE_FIELDS[entry[0] as number] as CodeField | undefined;
    if (!field) throw new LookCodeError(LOOK_CODE_ERRORS.version);
    seen.add(entry[0] as number);
    if (field === 'dateStamp') {
      if (entry[1] !== 1) throw new LookCodeError(LOOK_CODE_ERRORS.damaged);
      settings.dateStamp = true;
    } else settings[field] = entry[1];
  }
  let clean: CameraSettings;
  try { clean = copyCameraSettings(settings as unknown as CameraSettings); }
  catch (error) {
    // An unknown look or engine version is a version mismatch; a value out of range is damage.
    const message = error instanceof Error ? error.message : '';
    throw new LookCodeError(message.includes('버전') ? LOOK_CODE_ERRORS.version : LOOK_CODE_ERRORS.damaged);
  }
  let cleanName: string;
  try { cleanName = recipeName(n); } catch { throw new LookCodeError(LOOK_CODE_ERRORS.damaged); }
  return { name: cleanName, settings: clean };
}
