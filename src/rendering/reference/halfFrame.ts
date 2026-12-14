type Rect = { x: number; y: number; width: number; height: number };

/** The joined pair stays within this many pixels, like a half-frame camera's smaller frames. */
export const HALF_FRAME_MAX_PIXELS = 12_000_000;
/** The unexposed strip between the two frames, as a share of a frame's short side. */
export const HALF_FRAME_GAP = 0.03;

export function crop43(width: number, height: number): Rect {
  const ratio = width > height ? 4 / 3 : 3 / 4;
  const w = Math.floor(Math.min(width, height * ratio));
  const h = Math.floor(Math.min(height, width / ratio));
  return { x: (width - w) / 2, y: (height - h) / 2, width: w, height: h };
}

/**
 * Two upright camera frames (oriented sizes) side by side, or stacked when shot in landscape.
 * Each frame is its shot's 3:4 camera crop; the second covers the first's frame size, centred.
 * Everything is scaled once so the result stays within maxPixels.
 */
export function halfFrameLayout(first: { width: number; height: number }, second: { width: number; height: number },
  maxPixels = HALF_FRAME_MAX_PIXELS) {
  if (![first.width, first.height, second.width, second.height, maxPixels].every(value => Number.isFinite(value) && value > 0)) {
    throw new Error('Invalid half-frame geometry');
  }
  const frame = crop43(first.width, first.height);
  const sideBySide = frame.width <= frame.height;
  const gap = Math.round(HALF_FRAME_GAP * Math.min(frame.width, frame.height));
  const fullWidth = sideBySide ? frame.width * 2 + gap : frame.width;
  const fullHeight = sideBySide ? frame.height : frame.height * 2 + gap;
  const scale = Math.min(1, Math.sqrt(maxPixels / (fullWidth * fullHeight)));
  const cellWidth = Math.floor(frame.width * scale), cellHeight = Math.floor(frame.height * scale);
  const cellGap = Math.max(1, Math.round(gap * scale));
  const cells: Rect[] = [{ x: 0, y: 0, width: cellWidth, height: cellHeight },
    sideBySide ? { x: cellWidth + cellGap, y: 0, width: cellWidth, height: cellHeight }
      : { x: 0, y: cellHeight + cellGap, width: cellWidth, height: cellHeight }];
  const place = (source: { width: number; height: number }, cell: Rect) => {
    const crop = crop43(source.width, source.height);
    const factor = Math.max(cell.width / crop.width, cell.height / crop.height);
    // Source pixels that land in the cell: the crop, trimmed evenly if its shape differs from the cell's.
    const width = cell.width / factor, height = cell.height / factor;
    return { cell, factor, source: { x: crop.x + (crop.width - width) / 2, y: crop.y + (crop.height - height) / 2, width, height } };
  };
  return {
    width: sideBySide ? cellWidth * 2 + cellGap : cellWidth,
    height: sideBySide ? cellHeight : cellHeight * 2 + cellGap,
    sideBySide, gap: cellGap,
    frames: [place(first, cells[0]!), place(second, cells[1]!)] as const,
  };
}
