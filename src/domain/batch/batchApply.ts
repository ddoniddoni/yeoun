import { copyCameraSettings, type CameraSettings } from '../filters/cameraSettings';
import { createGrainSeed } from '../filters/grainSeed';
import { localStampDate } from '../filters/retroControls';
import type { Draft, Output, SelectedPhoto, Snapshot } from '../capture/controller';

/** One picker session at most; every photo is decoded, rendered and saved one after another. */
export const BATCH_LIMIT = 20;

export interface BatchPorts {
  pick(limit: number): Promise<readonly SelectedPhoto[]>;
  /** Resolves once the camera has released its resources and the app is in the foreground. */
  ready(): Promise<void>;
  active(): boolean;
  prepare(photo: SelectedPhoto, snapshot: Snapshot): Promise<Draft>;
  render(draft: Draft, snapshot: Snapshot): Promise<Output>;
  save(output: Output): Promise<void>;
  /** Removes every working file of one photo. Never touches the album original. */
  clear(snapshotId: string): Promise<void>;
  release(photo: SelectedPhoto): Promise<void>;
}

export type BatchPhase = 'idle' | 'picking' | 'running' | 'done';
export type BatchState = Readonly<{
  phase: BatchPhase;
  total: number;
  /** Photos finished either way, saved or failed. */
  processed: number;
  saved: number;
  failed: number;
  stopping?: boolean;
  /** Why the batch ended early, if it did. */
  message?: string;
}>;
const IDLE: BatchState = Object.freeze({ phase: 'idle', total: 0, processed: 0, saved: 0, failed: 0 });

/**
 * Applies one look to several album photos and saves each result as a new photo.
 * A photo counts as saved only after the gallery confirmed it; originals are never changed.
 * Like a single import, the date stamp is off: the import date is not when the photo was taken.
 */
export class BatchApplier {
  private state: BatchState = IDLE;
  private listeners = new Set<() => void>();
  private cancelled = false;
  constructor(private ports: BatchPorts, private makeId = () => `batch-${Date.now()}-${Math.random().toString(36).slice(2)}`) {}
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  getSnapshot = () => this.state;
  private publish(state: BatchState) { this.state = Object.freeze(state); for (const listener of this.listeners) listener(); }

  get running(): boolean { return this.state.phase === 'picking' || this.state.phase === 'running'; }

  /** Stop after the photo in progress; the ones not started are left untouched in the album. */
  cancel(): void {
    if (this.state.phase !== 'running' || this.cancelled) return;
    this.cancelled = true;
    this.publish({ ...this.state, stopping: true });
  }

  reset(): void { if (!this.running) this.publish(IDLE); }

  async run(settings: CameraSettings): Promise<void> {
    if (this.running) return;
    const frozen = copyCameraSettings({ ...settings, dateStamp: false });
    this.cancelled = false;
    this.publish({ ...IDLE, phase: 'picking' });
    let photos: readonly SelectedPhoto[] = [];
    let next = 0;
    try {
      try {
        const picked = await this.ports.pick(BATCH_LIMIT);
        photos = picked.slice(0, BATCH_LIMIT);
        // The picker honours the limit; if it ever returns more, their copies are released unprocessed.
        for (const extra of picked.slice(BATCH_LIMIT)) await this.ports.release(extra).catch(() => undefined);
      } catch (error) { this.publish({ ...IDLE, phase: 'done', message: errorText(error, '사진을 고르지 못했어요. 다시 골라 주세요.') }); return; }
      if (photos.length === 0) { this.publish(IDLE); return; }
      let saved = 0, failed = 0;
      const progress = (extra: Partial<BatchState> = {}) => this.publish({ phase: 'running', total: photos.length,
        processed: saved + failed, saved, failed, stopping: this.cancelled || undefined, ...extra });
      progress();
      for (; next < photos.length; next++) {
        if (this.cancelled) break;
        if (!this.ports.active()) { this.cancelled = true; return this.finish(saved, failed, photos.length, '앱을 벗어나서 멈췄어요. 남은 사진은 다시 골라 주세요.'); }
        const photo = photos[next]!;
        const now = new Date();
        const snapshot: Snapshot = Object.freeze({ id: this.makeId(), settings: frozen, position: 'back', capturedAt: now.toISOString(),
          stampDate: localStampDate(now), grainSeed: createGrainSeed(), flashMode: 'off' });
        try {
          await this.ports.ready();
          const draft = await this.ports.prepare(photo, snapshot);
          const output = await this.ports.render(draft, snapshot);
          try { await this.ports.save(output); }
          catch (error) {
            // A refused permission fails every later photo the same way: stop and say why.
            if (errorText(error, '').includes('권한')) {
              failed++; next++;
              return this.finish(saved, failed, photos.length, errorText(error, ''));
            }
            throw error;
          }
          saved++;
        } catch { failed++; }
        finally {
          await this.ports.clear(snapshot.id).catch(() => undefined);
          await this.ports.release(photo).catch(() => undefined);
        }
        progress();
      }
      this.finish(saved, failed, photos.length, this.cancelled && saved + failed < photos.length ? '멈췄어요. 남은 사진은 그대로예요.' : undefined);
    } finally {
      // Picker copies of photos never started are released too.
      for (const photo of photos.slice(next)) await this.ports.release(photo).catch(() => undefined);
      this.cancelled = false;
    }
  }

  private finish(saved: number, failed: number, total: number, message?: string) {
    this.publish({ phase: 'done', total, processed: saved + failed, saved, failed, message });
  }
}

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}
