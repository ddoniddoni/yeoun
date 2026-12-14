import type { Output, Snapshot } from '../capture/controller';

// A Gudak-style film roll: 24 exposures, hidden until the roll is developed.
export const ROLL_EXPOSURES = 24;
export const DEVELOP_MS = 60 * 60 * 1000;
const UUID = '[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const SHOT_NAME = new RegExp(`^shot-${UUID}\\.jpg$`);

export type RollShot = Readonly<{
  name: string; bytes: number; sha256: string; width: number; height: number;
  capturedAt: string; filterId: string; saved: boolean;
}>;
/** `sentAt`/`readyAt` exist once the roll is handed in; `revealed` once its photos were shown. */
export type FilmRoll = Readonly<{
  id: string; startedAt: number; shots: readonly RollShot[]; sentAt?: number; readyAt?: number; revealed: boolean;
}>;
export type RollStage = 'shooting' | 'developing' | 'developed';

export function rollStage(roll: FilmRoll, now: number): RollStage {
  return roll.readyAt === undefined ? 'shooting' : now < roll.readyAt ? 'developing' : 'developed';
}
/** Whole minutes left, rounded up, so "0분" never shows while still developing. */
export function minutesLeft(roll: FilmRoll, now: number): number {
  return roll.readyAt === undefined ? 0 : Math.max(0, Math.ceil((roll.readyAt - now) / 60_000));
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('ROLL_RECORD');
  return value as Record<string, unknown>;
}
function int(value: unknown, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) throw new Error('ROLL_NUMBER');
  return value;
}
function shot(value: unknown): RollShot {
  const item = record(value);
  if (typeof item.name !== 'string' || !SHOT_NAME.test(item.name) ||
    typeof item.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(item.sha256) ||
    typeof item.capturedAt !== 'string' || item.capturedAt.length !== 24 || !Number.isFinite(Date.parse(item.capturedAt)) ||
    typeof item.filterId !== 'string' || !/^[a-z-]{1,40}$/.test(item.filterId) || typeof item.saved !== 'boolean') {
    throw new Error('ROLL_SHOT');
  }
  const width = int(item.width, 1, 16_000), height = int(item.height, 1, 16_000);
  if (width * height > 16_000_000) throw new Error('ROLL_SHOT');
  return { name: item.name, bytes: int(item.bytes, 1, 100 * 1024 * 1024), sha256: item.sha256,
    width, height, capturedAt: item.capturedAt, filterId: item.filterId, saved: item.saved };
}
/** Stored JSON is untrusted: rebuild a whitelisted roll or throw. */
export function parseRoll(raw: string): FilmRoll {
  if (raw.length > 32_768) throw new Error('ROLL_SIZE');
  const data = record(JSON.parse(raw));
  if (typeof data.id !== 'string' || !new RegExp(`^${UUID}$`).test(data.id) ||
    !Array.isArray(data.shots) || data.shots.length > ROLL_EXPOSURES || typeof data.revealed !== 'boolean') throw new Error('ROLL_RECORD');
  const startedAt = int(data.startedAt, 1, 8_640_000_000_000_000);
  const shots = data.shots.map(shot);
  if (new Set(shots.map(item => item.name)).size !== shots.length) throw new Error('ROLL_SHOT');
  if ((data.sentAt === undefined) !== (data.readyAt === undefined)) throw new Error('ROLL_STAGE');
  if (data.sentAt === undefined) {
    if (data.revealed) throw new Error('ROLL_STAGE');
    return { id: data.id, startedAt, shots, revealed: false };
  }
  const sentAt = int(data.sentAt, startedAt, 8_640_000_000_000_000);
  const readyAt = int(data.readyAt, sentAt, 8_640_000_000_000_000);
  if (shots.length === 0) throw new Error('ROLL_STAGE');
  return { id: data.id, startedAt, shots, sentAt, readyAt, revealed: data.revealed };
}

export interface RollPorts {
  /** Every stored roll payload. */
  list(): Promise<string[]>;
  write(roll: FilmRoll): Promise<void>;
  remove(id: string): Promise<void>;
  /** Copy a working output into roll storage under `name`, verified. */
  keep(uri: string, name: string): Promise<{ bytes: number; sha256: string }>;
  /** Delete roll photos not named in `keep`. */
  prune(keep: string[]): Promise<void>;
  id(): string;
  now(): number;
}
export type RollState = Readonly<{ phase: 'loading' | 'ready' | 'error'; rolls: readonly FilmRoll[] }>;
export type ShotResult = Readonly<{ roll: FilmRoll; remaining: number; sent: boolean }>;

/** Newest roll first. One roll at a time is being shot; handed-in rolls accumulate until deleted. */
export class FilmRollStore {
  private state: RollState = { phase: 'loading', rolls: [] };
  private listeners = new Set<() => void>();
  private queue: Promise<unknown> = Promise.resolve();
  /** False when a stored record failed to parse: then no file may be treated as an orphan. */
  private prunable = false;
  constructor(private ports: RollPorts, private developMs = DEVELOP_MS) {}
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  getSnapshot = () => this.state;
  private set(state: RollState) { this.state = state; for (const listener of this.listeners) listener(); }
  private serial<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.then(task, task);
    this.queue = next.catch(() => undefined);
    return next;
  }
  private replace(roll: FilmRoll) {
    const rolls = [roll, ...this.state.rolls.filter(item => item.id !== roll.id)].sort((a, b) => b.startedAt - a.startedAt);
    this.set({ ...this.state, rolls });
  }
  active(): FilmRoll | undefined { return this.state.rolls.find(roll => roll.readyAt === undefined); }

  load(): Promise<void> {
    return this.serial(async () => {
      try {
        let clean = true;
        const rolls: FilmRoll[] = [];
        for (const raw of await this.ports.list()) {
          try { rolls.push(parseRoll(raw)); } catch { clean = false; }
        }
        rolls.sort((a, b) => b.startedAt - a.startedAt);
        // Orphans come from a copy that finished before its record was written. Never prune
        // while any record failed to parse: its photos would look like orphans.
        this.prunable = clean;
        this.set({ phase: 'ready', rolls });
        await this.prune();
      } catch { this.set({ phase: 'error', rolls: [] }); }
    });
  }

  /** Keep a filtered photo on the current roll; the 24th exposure hands the roll in. */
  addShot(output: Output, snapshot: Snapshot): Promise<ShotResult> {
    return this.serial(async () => {
      if (this.state.phase !== 'ready') throw new Error('ROLL_NOT_READY');
      const now = this.ports.now();
      const roll = this.active() ?? { id: this.ports.id(), startedAt: now, shots: [], revealed: false };
      if (roll.shots.length >= ROLL_EXPOSURES) throw new Error('ROLL_FULL');
      const name = `shot-${this.ports.id()}.jpg`;
      const kept = await this.ports.keep(output.uri, name);
      if (kept.bytes !== output.bytes) { await this.prune(); throw new Error('ROLL_SIZE'); }
      const shots = [...roll.shots, { name, ...kept, width: output.width, height: output.height,
        capturedAt: snapshot.capturedAt, filterId: snapshot.settings.filterId, saved: false }];
      const full = shots.length === ROLL_EXPOSURES;
      const next: FilmRoll = full ? { ...roll, shots, sentAt: now, readyAt: now + this.developMs } : { ...roll, shots };
      try { await this.ports.write(next); }
      catch (error) { await this.prune(); throw error; }
      this.replace(next);
      return { roll: next, remaining: ROLL_EXPOSURES - shots.length, sent: full };
    });
  }
  /** Hand in a partly used roll. */
  develop(id: string): Promise<FilmRoll> {
    return this.update(id, roll => {
      if (roll.readyAt !== undefined || roll.shots.length === 0) throw new Error('ROLL_STAGE');
      const now = this.ports.now();
      return { ...roll, sentAt: now, readyAt: now + this.developMs };
    });
  }
  /** The reveal animation has played once; later visits show the prints directly. */
  reveal(id: string): Promise<FilmRoll> {
    return this.update(id, roll => {
      if (rollStage(roll, this.ports.now()) !== 'developed') throw new Error('ROLL_STAGE');
      return roll.revealed ? roll : { ...roll, revealed: true };
    });
  }
  /** Only after the gallery save itself succeeded. */
  markSaved(id: string, name: string): Promise<FilmRoll> {
    return this.update(id, roll => {
      if (!roll.shots.some(item => item.name === name)) throw new Error('ROLL_SHOT');
      return { ...roll, shots: roll.shots.map(item => item.name === name ? { ...item, saved: true } : item) };
    });
  }
  deleteRoll(id: string): Promise<void> {
    return this.serial(async () => {
      await this.ports.remove(id);
      this.set({ ...this.state, rolls: this.state.rolls.filter(roll => roll.id !== id) });
      await this.prune();
    });
  }
  private update(id: string, change: (roll: FilmRoll) => FilmRoll): Promise<FilmRoll> {
    return this.serial(async () => {
      const roll = this.state.rolls.find(item => item.id === id);
      if (!roll) throw new Error('ROLL_MISSING');
      const next = change(roll);
      if (next !== roll) { await this.ports.write(next); this.replace(next); }
      return next;
    });
  }
  private async prune() {
    if (!this.prunable) return;
    try { await this.ports.prune(this.state.rolls.flatMap(roll => roll.shots.map(item => item.name))); }
    catch { /* The next load retries; a leftover file is never shown. */ }
  }
}
