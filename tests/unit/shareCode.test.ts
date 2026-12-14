import { CAMERA_FILTERS, cameraSettings, cameraSettingsKey, type CameraSettings } from '../../src/domain/filters/cameraSettings';
import { CODE_FIELDS, CODE_FILTERS, LOOK_CODE_ERRORS, decodeLookCode, encodeLookCode, lookShareMessage } from '../../src/domain/recipes/shareCode';

const tuned = (): CameraSettings => ({ ...cameraSettings('retro-film'), intensity: 0.73, grain: 0.41, vignette: 0.2,
  directFlash: 0.6, warmth: -0.35, blueHue: 0.25, shadowHue: 0.6, shadowTint: 0.45, splitBalance: -0.2, dateStamp: true });

test('every look survives the trip exactly, with its name', () => {
  for (const filter of CAMERA_FILTERS) {
    const settings = cameraSettings(filter.id);
    const decoded = decodeLookCode(encodeLookCode('오후 산책', settings));
    expect(cameraSettingsKey(decoded.settings)).toBe(cameraSettingsKey(settings));
    expect(decoded.name).toBe('오후 산책');
  }
  const settings = tuned();
  const code = encodeLookCode('비 오는 날 🌧️', settings);
  expect(code).toMatch(/^LOOK1\.[A-Za-z0-9_-]+\.[0-9a-z]+$/);
  expect(code.length).toBeLessThan(400);
  const decoded = decodeLookCode(code);
  expect(decoded.name).toBe('비 오는 날 🌧️');
  expect(decoded.settings).toEqual(settings);
});

test('the code is found inside the shared message and whatever a chat app adds around it', () => {
  const code = encodeLookCode('필름 산책', tuned());
  const message = lookShareMessage('필름 산책', code);
  expect(message).toContain(code);
  expect(decodeLookCode(`[친구] 오후 3:02\n${message}\n`).name).toBe('필름 산책');
  expect(decodeLookCode(`  ${code}  `).settings.directFlash).toBe(0.6);
});

test('missing, damaged, truncated and foreign codes are refused with a reason', () => {
  const code = encodeLookCode('필름 산책', tuned());
  expect(() => decodeLookCode('안녕하세요')).toThrow(LOOK_CODE_ERRORS.missing);
  const flipped = code.replace(/\.([A-Za-z0-9_-])/, (_, c: string) => `.${c === 'A' ? 'B' : 'A'}`);
  expect(() => decodeLookCode(flipped)).toThrow(LOOK_CODE_ERRORS.damaged);
  const [prefix, body, sum] = code.split('.') as [string, string, string];
  expect(() => decodeLookCode(`${prefix}.${body.slice(0, -5)}.${sum}`)).toThrow(LOOK_CODE_ERRORS.damaged);
  // Hand-built bodies with a valid checksum reach the field checks.
  const forge = (data: unknown) => {
    const json = JSON.stringify(data);
    const body64 = Buffer.from(json, 'utf8').toString('base64url');
    let hash = 0x811c9dc5;
    for (let i = 0; i < body64.length; i++) { hash ^= body64.charCodeAt(i); hash = Math.imul(hash, 0x01000193) >>> 0; }
    return `LOOK1.${body64}.${hash.toString(36)}`;
  };
  const base = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Record<string, unknown>;
  expect(decodeLookCode(forge(base)).name).toBe('필름 산책');
  expect(() => decodeLookCode(forge({ ...base, r: 'lut-camera-9.0.0' }))).toThrow(LOOK_CODE_ERRORS.version);
  expect(() => decodeLookCode(forge({ ...base, l: '9.9.9' }))).toThrow(LOOK_CODE_ERRORS.version);
  expect(() => decodeLookCode(forge({ ...base, f: CODE_FILTERS.length }))).toThrow(LOOK_CODE_ERRORS.version);
  expect(() => decodeLookCode(forge({ ...base, d: [[CODE_FIELDS.length, 0.5]] }))).toThrow(LOOK_CODE_ERRORS.version);
  expect(() => decodeLookCode(forge({ ...base, d: [[0, 1.5]] }))).toThrow(LOOK_CODE_ERRORS.damaged);
  expect(() => decodeLookCode(forge({ ...base, d: [[1, 0.2], [1, 0.3]] }))).toThrow(LOOK_CODE_ERRORS.damaged);
  expect(() => decodeLookCode(forge({ ...base, d: [[CODE_FIELDS.indexOf('dateStamp'), 2]] }))).toThrow(LOOK_CODE_ERRORS.damaged);
  expect(() => decodeLookCode(forge({ ...base, n: '' }))).toThrow(LOOK_CODE_ERRORS.damaged);
  expect(() => decodeLookCode(forge({ ...base, n: '줄\n바꿈' }))).toThrow(LOOK_CODE_ERRORS.damaged);
  expect(() => decodeLookCode(forge([1, 2]))).toThrow(LOOK_CODE_ERRORS.damaged);
  // Only settings travel: the decoded look never carries anything else.
  expect(Object.keys(decodeLookCode(forge({ ...base, photo: 'file:///x.jpg' })).settings)).not.toContain('photo');
});

test('the tables cover every setting and filter, and published indices never move', () => {
  const settings = cameraSettings('retro-film') as unknown as Record<string, unknown>;
  const valueKeys = Object.keys(settings).filter(key => !['filterId', 'lookVersion', 'engineVersion', 'rendererVersion'].includes(key));
  expect([...CODE_FIELDS].sort()).toEqual(valueKeys.sort());
  expect([...CODE_FILTERS].sort()).toEqual(CAMERA_FILTERS.map(filter => filter.id).sort());
  // Version 1 as published: append new entries, never reorder.
  expect(CODE_FIELDS.slice(0, 4)).toEqual(['intensity', 'grain', 'bloom', 'vignette']);
  expect(CODE_FIELDS.indexOf('directFlash')).toBe(17);
  expect(CODE_FIELDS.indexOf('dateStamp')).toBe(45);
  expect(CODE_FIELDS.slice(46)).toEqual(['filmEdge', 'stampFormat', 'stampColor']);
  expect(CODE_FILTERS.indexOf('retro-film')).toBe(12);
  expect(CODE_FILTERS.indexOf('portrait-mono')).toBe(19);
});
