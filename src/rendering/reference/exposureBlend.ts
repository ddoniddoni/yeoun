// Double exposure geometry and blend. CPU reference only: camera pixels never pass through JS.

/** Where the second shot sits on the first: scaled to cover the first's oriented frame, centred. */
export function coverPlacement(targetWidth: number, targetHeight: number, width: number, height: number) {
  if (![targetWidth, targetHeight, width, height].every(value => Number.isFinite(value) && value > 0)) {
    throw new Error('Invalid exposure geometry');
  }
  const scale = Math.max(targetWidth / width, targetHeight / height);
  return { scale, x: (targetWidth - width * scale) / 2, y: (targetHeight - height * scale) / 2 };
}

/**
 * Skia's Screen blend on encoded sRGB values: r = a + b - ab. Black leaves the other shot untouched,
 * white stays white, and the dark parts of one shot are where the other shows through.
 */
export function screenBlend(a: number, b: number): number {
  if (![a, b].every(value => Number.isFinite(value) && value >= 0 && value <= 1)) throw new Error('Invalid exposure value');
  return a + b - a * b;
}
