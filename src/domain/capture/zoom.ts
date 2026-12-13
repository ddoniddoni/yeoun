/** Digital zoom on the one physical lens the app opens. 1× is that lens's native view. */
export type ZoomRange = { min: number; max: number };
export type ZoomState = { deviceId: string; value: number; range?: ZoomRange };
export type ZoomPort = { range: ZoomRange; set(value: number): Promise<void> };
/** Past this a 12MP crop is too soft to be worth offering, whatever the sensor allows. */
export const MAX_USER_ZOOM = 5;
const STEP = 0.05;

/** The part of the device range the app offers; undefined when the lens cannot zoom in. */
export function zoomRange(deviceMin: number, deviceMax: number): ZoomRange | undefined {
  if (!Number.isFinite(deviceMin) || !Number.isFinite(deviceMax)) return undefined;
  const min = Math.max(1, deviceMin);
  const max = Math.min(MAX_USER_ZOOM, deviceMax);
  return max - min >= STEP ? { min, max } : undefined;
}
/** Clamped and snapped to 0.05 steps, so a pinch produces a bounded number of camera updates. */
export function clampZoom(value: number, range: ZoomRange): number {
  if (!Number.isFinite(value)) return range.min;
  const snapped = Math.round(value / STEP) * STEP;
  return Math.min(range.max, Math.max(range.min, Number(snapped.toFixed(2))));
}
/** Zoom follows the ratio of finger distances since the pinch began. */
export function pinchZoom(startZoom: number, startDistance: number, distance: number): number {
  if (!(startDistance > 0) || !Number.isFinite(distance)) return startZoom;
  return startZoom * distance / startDistance;
}
export function touchDistance(a: { pageX: number; pageY: number }, b: { pageX: number; pageY: number }): number {
  return Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
}
/** The pill toggles between 1× and 2×; from anywhere else it returns to 1×. */
export function nextZoomStop(current: number, range: ZoomRange): number {
  return current === range.min && range.max >= 2 ? 2 : range.min;
}
export function zoomLabel(value: number): string {
  return `${Number(value.toFixed(1))}×`;
}

/**
 * Sends only the latest requested value to the camera, one call at a time.
 * The wanted value survives a session restart on the same lens and is applied again on connect.
 */
export class ZoomDriver {
  private port: ZoomPort | undefined;
  private wanted = 1;
  private applied: number | undefined;
  private busy = false;
  constructor(private readonly deviceId: string, private readonly onChange: (state: ZoomState) => void) {}
  connect(port: ZoomPort): void {
    this.port = port; this.applied = undefined;
    this.wanted = clampZoom(this.wanted, port.range);
    this.emit(); void this.pump();
  }
  disconnect(): void {
    if (!this.port) return;
    this.port = undefined; this.emit();
  }
  request(value: number): void {
    if (!this.port) return;
    const next = clampZoom(value, this.port.range);
    if (next === this.wanted) return;
    this.wanted = next; this.emit(); void this.pump();
  }
  private emit(): void {
    this.onChange({ deviceId: this.deviceId, value: this.wanted, range: this.port?.range });
  }
  private async pump(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      while (this.port && this.applied !== this.wanted) {
        const port = this.port, value = this.wanted;
        try {
          await port.set(value);
          if (this.port === port) this.applied = value;
        } catch {
          // Show what the camera is really at instead of a value it refused.
          if (this.port === port) { this.wanted = this.applied ?? port.range.min; this.emit(); }
          break;
        }
      }
    } finally { this.busy = false; }
  }
}
