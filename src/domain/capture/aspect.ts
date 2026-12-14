// Capture framing. Session-only; a captured snapshot keeps its own aspect for export, edits and recovery.
export const CAPTURE_ASPECTS = ['3:4', '1:1'] as const;
export type CaptureAspect = typeof CAPTURE_ASPECTS[number];
/** How an export crops its source: the camera's 3:4, a centred square, or an imported photo as-is. */
export type Framing = 'camera' | 'square' | 'full';

export function nextAspect(aspect: CaptureAspect): CaptureAspect {
  return CAPTURE_ASPECTS[(CAPTURE_ASPECTS.indexOf(aspect) + 1) % CAPTURE_ASPECTS.length]!;
}

/** Imported photos keep their own shape; camera shots use the aspect chosen when they were taken. */
export function captureFraming(aspect: CaptureAspect | undefined, imported: boolean): Framing {
  return imported ? 'full' : aspect === '1:1' ? 'square' : 'camera';
}

/** Stored snapshots predate the field: absent means 3:4. Anything else is rejected. */
export function parseAspect(value: unknown): CaptureAspect | undefined {
  if (value === undefined) return undefined;
  if (value !== '1:1' && value !== '3:4') throw new Error('Invalid capture aspect');
  return value;
}

/** Height of each bar that masks the 3:4 viewfinder down to its centred square. */
export function squareMaskHeight(viewfinderWidth: number): number {
  return Math.max(0, viewfinderWidth * (4 / 3 - 1) / 2);
}
