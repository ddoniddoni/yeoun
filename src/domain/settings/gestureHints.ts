export interface GestureHintRepository {
  read(): Promise<string | null>;
  write(raw: string): Promise<void>;
}
/** True once the viewfinder gestures have been shown, dismissed or used. */
export function parseGestureHints(raw: string | null): boolean {
  if (raw === null) return false;
  const value: unknown = JSON.parse(raw);
  if (!value || typeof value !== 'object' || !('schemaVersion' in value) || value.schemaVersion !== 1
    || !('seen' in value) || typeof value.seen !== 'boolean') throw new Error('GESTURE_HINTS_FORMAT');
  return value.seen;
}
export function serializeGestureHints(seen: boolean): string {
  return JSON.stringify({ schemaVersion: 1, seen });
}
export type GestureHintState = 'loading' | 'pending' | 'done';

/**
 * Shows the viewfinder gestures once. It ends the first time the hint is closed or either gesture is used.
 * A record that cannot be read never shows the hint: a missed tip costs less than one that keeps returning.
 * A failed write still ends it for this session; it may then appear once more on a later launch.
 */
export class GestureHintStore {
  private state: GestureHintState = 'loading';
  private started = false;
  private listeners = new Set<() => void>();
  constructor(private repository: GestureHintRepository) {}
  getSnapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  private publish(state: GestureHintState) {
    if (state === this.state) return;
    this.state = state;
    this.listeners.forEach(listener => listener());
  }
  load = async (): Promise<void> => {
    if (this.started) return;
    this.started = true;
    try {
      const seen = parseGestureHints(await this.repository.read());
      // A dismissal that arrived while reading wins.
      if (this.state === 'loading') this.publish(seen ? 'done' : 'pending');
    } catch { if (this.state === 'loading') this.publish('done'); }
  };
  dismiss = async (): Promise<void> => {
    if (this.state === 'done') return;
    this.publish('done');
    try { await this.repository.write(serializeGestureHints(true)); } catch { /* Ends for this session only. */ }
  };
}
