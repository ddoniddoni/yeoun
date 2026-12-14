import { crop43 } from './halfFrame.ts';

type Rect = { x: number; y: number; width: number; height: number };
type Size = { width: number; height: number };

/** The joined strip stays within this many pixels, like the half-frame pair. */
export const PHOTO_STRIP_MAX_PIXELS = 12_000_000;
export const PHOTO_STRIP_SHOTS = 4;
/** Paper around and between the frames, as shares of a frame's side; the foot is left for the date. */
export const PHOTO_STRIP_PAPER = { margin: 0.06, gap: 0.04, foot: 0.32 } as const;
/** Warm white booth paper. The look filters the joined strip, so it is tinted with the photos. */
export const PHOTO_STRIP_PAPER_COLOR = '#F4F1EA';

/** The centred square of a shot's 3:4 camera crop: the same frame the square viewfinder shows. */
export function stripFrame(source: Size): Rect {
  const crop = crop43(source.width, source.height);
  const side = Math.min(crop.width, crop.height);
  return { x: crop.x + (crop.width - side) / 2, y: crop.y + (crop.height - side) / 2, width: side, height: side };
}

/**
 * Four square frames one above another on paper, like a photo-booth strip. The first shot (an
 * oriented size) sets the frame size; everything is scaled once to stay within maxPixels.
 */
export function photoStripLayout(first: Size, maxPixels = PHOTO_STRIP_MAX_PIXELS) {
  if (![first.width, first.height, maxPixels].every(value => Number.isFinite(value) && value > 0)) {
    throw new Error('Invalid photo strip geometry');
  }
  const side = stripFrame(first).width;
  const { margin, gap, foot } = PHOTO_STRIP_PAPER;
  const fullWidth = side * (1 + 2 * margin);
  const fullHeight = side * (PHOTO_STRIP_SHOTS + margin + (PHOTO_STRIP_SHOTS - 1) * gap + foot);
  const scale = Math.min(1, Math.sqrt(maxPixels / (fullWidth * fullHeight)));
  const paper = (cell: number) => {
    const m = Math.max(1, Math.round(margin * cell)), g = Math.max(1, Math.round(gap * cell)), f = Math.round(foot * cell);
    return { m, g, width: cell + 2 * m, height: m + PHOTO_STRIP_SHOTS * cell + (PHOTO_STRIP_SHOTS - 1) * g + f };
  };
  // Rounding the paper can add a few rows: shrink the frame until the strip fits.
  let cell = Math.max(1, Math.floor(side * scale));
  while (cell > 1 && paper(cell).width * paper(cell).height > maxPixels) cell--;
  const { m, g, width, height } = paper(cell);
  const cells: Rect[] = Array.from({ length: PHOTO_STRIP_SHOTS }, (_, index) => ({ x: m, y: m + index * (cell + g), width: cell, height: cell }));
  return { width, height, cells };
}

/** Where a shot (an oriented size) is read from to fill a cell: its square frame, scaled once. */
export function stripPlacement(source: Size, cell: Rect) {
  const frame = stripFrame(source);
  return { cell, factor: cell.width / frame.width, source: frame };
}
