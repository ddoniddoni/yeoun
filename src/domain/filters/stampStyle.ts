/**
 * How the date stamp is printed. Chosen like other look settings (saved in My Looks and share codes);
 * absent in older records means the first option, the stamp as it always was.
 */
export const STAMP_FORMATS = [
  { name: '26.10.30', caption: '연.월.일' },
  { name: "'26 10 30", caption: "'연 월 일, 일본 똑딱이" },
  { name: "10 30 '26", caption: "월 일 '연, 미국식" },
] as const;
export const STAMP_COLORS = [
  { name: '주황', rgb: [1.0, 0.43, 0.12] },
  { name: '노랑', rgb: [1.0, 0.8, 0.22] },
  { name: '빨강', rgb: [0.95, 0.22, 0.14] },
] as const;
export type StampStyle = Readonly<{ stampFormat: number; stampColor: number }>;
export const NO_STAMP_STYLE: StampStyle = { stampFormat: 0, stampColor: 0 };

export function stampChoice(value: unknown, count: number): number {
  if (value === undefined) return 0;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value >= count) throw new Error('날짜 도장 모양이 올바르지 않아요.');
  return value;
}

/** The text the shader draws for a yymmdd date, as a CPU reference and for labels. */
export function stampText(stampDate: number, format: number): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  const year = pad(Math.floor(stampDate / 10000)), month = pad(Math.floor(stampDate / 100) % 100), day = pad(stampDate % 100);
  return format === 1 ? `'${year} ${month} ${day}` : format === 2 ? `${month} ${day} '${year}` : `${year}.${month}.${day}`;
}
