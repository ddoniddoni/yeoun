import { SELECTABLE_FILTERS, type CameraFilterId } from './cameraSettings';

export type SwipeDirection = 'next' | 'previous';

/** A drag becomes a filter swipe only once it is clearly sideways, so taps and vertical scrolls pass through. */
export function claimsHorizontalSwipe(dx: number, dy: number): boolean {
  return Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.5;
}

/** Release decision: a long drag, or a short quick flick. Leftward moves to the next look. */
export function swipeDirection(dx: number, dy: number, vx: number): SwipeDirection | undefined {
  if (![dx, dy, vx].every(Number.isFinite) || Math.abs(dx) <= Math.abs(dy) * 1.5) return undefined;
  const distance = Math.abs(dx);
  if (distance < 56 && !(distance >= 24 && Math.abs(vx) >= 0.4)) return undefined;
  return dx < 0 ? 'next' : 'previous';
}

/**
 * Same order as the quick strip. The list does not wrap: the ends return undefined.
 * A retired look sits after the last one, as it does in the strip, so only 'previous' leaves it.
 */
export function adjacentFilterId(current: CameraFilterId, direction: SwipeDirection): CameraFilterId | undefined {
  const found = SELECTABLE_FILTERS.findIndex(filter => filter.id === current);
  const index = found < 0 ? SELECTABLE_FILTERS.length : found;
  return SELECTABLE_FILTERS[index + (direction === 'next' ? 1 : -1)]?.id;
}
