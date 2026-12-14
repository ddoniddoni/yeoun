import { assertGrainSeed, createGrainSeed } from '../filters/grainSeed';
import { cameraSettingsKey, copyCameraSettings, type CameraSettings } from '../filters/cameraSettings';
import { assertFlashMode, type PhotoFlashMode } from './flash';
import { copyExposure, type ExposureReading } from './metering';
import { localStampDate } from '../filters/retroControls';
import { restoredState, type RecoveryPort, type RestoredCapture } from './recovery';
import type { CaptureAspect } from './aspect';
export type Snapshot = Readonly<{
  id: string; settings: CameraSettings; position: 'front' | 'back'; capturedAt: string; grainSeed: number;
  flashMode: PhotoFlashMode; stampDate: number;
  sourceExposure?: ExposureReading;
  /** Present only for square shots; absent means the camera's 3:4. */
  aspect?: CaptureAspect;
}>;
export type ImportedPhotoInfo = Readonly<{ resized: boolean; flattened: boolean }>;
export type Draft = Readonly<{ sourceUri: string; width: number; height: number; orientation: string; mirrored: boolean;
  imported?: ImportedPhotoInfo }>;
export type SelectedPhoto = Readonly<{ uri: string }>;
export interface ImportPorts {
  pick(): Promise<SelectedPhoto | null>;
  prepare(photo: SelectedPhoto, snapshot: Snapshot): Promise<Draft>;
  release(photo: SelectedPhoto): Promise<void>;
}
export type Output = Readonly<{ uri: string; width: number; height: number; bytes: number }>;
export type SharePort = (output: Output, canPresent: () => boolean) => Promise<void>;
export type Phase = 'idle' | 'picking' | 'importing' | 'capturing' | 'rendering' | 'file-ready' | 'saving-gallery' | 'save-uncertain' | 'saved' | 'failed' | 'cancelled';
export type CaptureState = Readonly<{
  phase: Phase; output?: Output; message?: string; canRetryRender?: boolean;
  original?: Output; preparingOriginal?: boolean; originalError?: string;
  outputSettings?: CameraSettings; editing?: boolean; editError?: string;
  sharing?: boolean; shareError?: string;
  resolvingSave?: boolean;
  imported?: ImportedPhotoInfo;
  /** Double exposure, half frame, strip: an unfiltered, display-sized copy of the last held shot, shown as a guide. */
  exposure?: Output;
  /** Every held shot's guide, in shooting order (a strip shows them all). Present only while shots are held. */
  heldShots?: readonly Output[];
}>;
export interface CapturePorts {
  capture(snapshot: Snapshot): Promise<Draft>;
  // Each positive revision must write a distinct file, never overwrite an accepted output.
  render(draft: Draft, snapshot: Snapshot, revision?: number): Promise<Output>;
  renderOriginal(draft: Draft, snapshot: Snapshot): Promise<Output>;
  save(output: Output): Promise<void>;
  remove(uri: string): Promise<void>;
  // Double exposure, half frame, strip: join the held raw sources and the last shot, in shooting order,
  // into one new source file owned by the last snapshot.
  combine?(drafts: readonly Draft[], snapshot: Snapshot): Promise<Draft>;
}
type HeldExposure = Readonly<{ draft: Draft; ghost: Output }>;
/** A strip holds three shots before the fourth joins them. */
export const MAX_HELD_SHOTS = 3;
const BLEND_FAILED = '컷을 합치지 못했어요. 찍은 사진은 모두 지웠어요. 다시 찍어 주세요.';
// Owns source, export, optional comparison and one in-flight operation; no native objects in state.
export class CaptureController {
  state: CaptureState = { phase: 'idle' };
  private busy = false;
  private epoch = 0;
  private closed = false;
  private draft?: Draft;
  private snapshot?: Snapshot;
  private output?: Output;
  private original?: Output;
  private revision = 0;
  private held: HeldExposure[] = [];
  constructor(private ports: CapturePorts, private notify: (state: CaptureState) => void,
    private recovery?: RecoveryPort, restored?: RestoredCapture) {
    this.draft = restored?.draft; this.snapshot = restored?.snapshot; this.output = restored?.output;
    this.state = restoredState(restored);
  }
  private emit(state: CaptureState) {
    const held = this.held.length
      ? { ...state, exposure: this.held[this.held.length - 1]!.ghost, heldShots: this.held.map(shot => shot.ghost) } : state;
    this.state = this.draft?.imported ? { ...held, imported: this.draft.imported } : held;
    if (!this.closed) this.notify(this.state);
  }
  interrupt() { this.epoch++; } // Native operations finish and release before their results are dropped.
  close() { this.closed = true; this.interrupt(); if (!this.busy) void this.clearFiles(); }
  private async clearHeld() {
    const held = this.held;
    this.held = [];
    await Promise.all(held.flatMap(shot => [this.ports.remove(shot.draft.sourceUri), this.ports.remove(shot.ghost.uri)]));
  }
  private async clearFiles() {
    await this.clearHeld();
    const uris = [this.draft?.sourceUri, this.output?.uri, this.original?.uri];
    this.draft = undefined; this.output = undefined; this.snapshot = undefined;
    this.original = undefined;
    this.revision = 0;
    await Promise.all(uris.filter((uri): uri is string => !!uri).map(uri => this.ports.remove(uri)));
  }
  async discard(): Promise<void> {
    if (this.busy || this.closed) return;
    this.busy = true;
    try { await this.recovery?.discard(); await this.clearFiles(); this.emit({ phase: 'idle' }); }
    finally { this.busy = false; }
  }
  private async renderAccepted(draft: Draft, snapshot: Snapshot, epoch: number, revision?: number): Promise<Output | undefined> {
    const output = await this.ports.render(draft, snapshot, revision);
    if (epoch !== this.epoch) { await this.ports.remove(output.uri); return; }
    try { if (this.recovery) await this.recovery.checkpoint(draft, snapshot, output); }
    catch {
      await this.ports.remove(output.uri);
      throw new Error('편집 사진을 보관하지 못했어요. 저장 공간을 확인하고 다시 적용해 주세요.');
    }
    // Once journal commit begins, accept the valid result even if backgrounded meanwhile.
    // close() still cleans working copies in finally; the independent checkpoint survives.
    return output;
  }
  private cameraSnapshot(settings: CameraSettings, position: 'front' | 'back', grainSeed: number,
    flashMode: PhotoFlashMode, sourceExposure?: ExposureReading, aspect: CaptureAspect = '3:4'): Snapshot {
    assertGrainSeed(grainSeed);
    assertFlashMode(flashMode);
    const now = new Date();
    return Object.freeze({ id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      capturedAt: now.toISOString(), stampDate: localStampDate(now), position, grainSeed, flashMode,
      sourceExposure: sourceExposure ? copyExposure(sourceExposure) : undefined, settings: copyCameraSettings(settings),
      ...(aspect !== '3:4' ? { aspect } : {}) });
  }
  /**
   * A shot that a later one joins (double exposure, half frame, strip): keep the raw shot and a
   * display guide, stay on the camera. Nothing is filtered or saved yet; the next capture() joins
   * every held shot. `total` is how many shots the photo needs, so at most total - 1 are held.
   */
  async holdShot(settings: CameraSettings, position: 'front' | 'back', grainSeed = createGrainSeed(), flashMode: PhotoFlashMode = 'off',
    sourceExposure?: ExposureReading, total = 2): Promise<void> {
    if (this.busy || this.closed || this.draft || !this.ports.combine || !Number.isInteger(total) ||
      this.held.length >= Math.min(total - 1, MAX_HELD_SHOTS)) return;
    this.busy = true;
    const epoch = this.epoch;
    let draft: Draft | undefined;
    try {
      const snapshot = this.cameraSnapshot(settings, position, grainSeed, flashMode, sourceExposure);
      this.emit({ phase: 'capturing' });
      draft = await this.ports.capture(snapshot);
      if (epoch !== this.epoch) { await this.ports.remove(draft.sourceUri); this.emit({ phase: 'cancelled' }); return; }
      const ghost = await this.ports.renderOriginal(draft, snapshot);
      if (epoch !== this.epoch) {
        await Promise.all([this.ports.remove(draft.sourceUri), this.ports.remove(ghost.uri)]);
        this.emit({ phase: 'cancelled' }); return;
      }
      this.held = [...this.held, { draft, ghost }];
      this.emit({ phase: 'idle' });
    } catch {
      if (draft) await this.ports.remove(draft.sourceUri);
      this.emit({ phase: 'idle', message: `${['첫', '두', '세'][this.held.length] ?? `${this.held.length + 1}`} 번째 컷을 담지 못했어요. 다시 찍어 주세요.` });
    } finally { this.busy = false; if (this.closed) await this.clearFiles(); }
  }
  /**
   * Replace the fresh capture with its join onto the held shots. The join becomes the only
   * source: filtering, editing, comparison and recovery all start from it. False after cleanup on failure.
   */
  private async blendHeld(): Promise<boolean> {
    if (!this.held.length || !this.draft || !this.snapshot || !this.ports.combine) return true;
    const last = this.draft;
    try { this.draft = await this.ports.combine([...this.held.map(shot => shot.draft), last], this.snapshot); }
    catch { await this.clearFiles(); return false; }
    await this.ports.remove(last.sourceUri);
    await this.clearHeld();
    return true;
  }
  /**
   * Film roll: filter the shot like any other, hand the file to `keep`, then drop every working
   * file. No result screen, recovery journal or gallery save; the roll owns the kept copy.
   * True only after `keep` succeeded.
   */
  async captureToRoll(settings: CameraSettings, position: 'front' | 'back', grainSeed: number, flashMode: PhotoFlashMode,
    sourceExposure: ExposureReading | undefined, aspect: CaptureAspect, keep: (output: Output, snapshot: Snapshot) => Promise<void>): Promise<boolean> {
    if (this.busy || this.closed || this.draft) return false;
    this.busy = true;
    const epoch = this.epoch;
    let output: Output | undefined;
    let next: CaptureState = { phase: 'cancelled' };
    try {
      this.snapshot = this.cameraSnapshot(settings, position, grainSeed, flashMode, sourceExposure, aspect);
      this.emit({ phase: 'capturing' });
      this.draft = await this.ports.capture(this.snapshot);
      if (epoch !== this.epoch) return false;
      if (this.held.length && !await this.blendHeld()) { next = { phase: 'idle', message: BLEND_FAILED }; return false; }
      if (epoch !== this.epoch) return false;
      this.emit({ phase: 'rendering' });
      output = await this.ports.render(this.draft, this.snapshot);
      if (epoch !== this.epoch) return false;
      await keep(output, this.snapshot);
      next = { phase: 'idle' };
      return true;
    } catch {
      next = { phase: 'idle', message: '필름에 담지 못했어요. 이 컷은 세지 않았어요. 다시 찍어 주세요.' };
      return false;
    } finally {
      if (output) await this.ports.remove(output.uri);
      await this.clearFiles();
      this.busy = false;
      this.emit(next);
    }
  }
  /** Drop every held shot and its guide; the camera stays ready for a new first shot. */
  async releaseExposure(): Promise<void> {
    if (this.busy || this.closed || !this.held.length) return;
    this.busy = true;
    try { await this.clearHeld(); this.emit({ phase: 'idle' }); }
    finally { this.busy = false; }
  }
  async capture(settings: CameraSettings, position: 'front' | 'back', grainSeed = createGrainSeed(), flashMode: PhotoFlashMode = 'off',
    sourceExposure?: ExposureReading, aspect: CaptureAspect = '3:4'): Promise<void> {
    if (this.busy || this.closed || this.draft) return;
    this.busy = true;
    const epoch = this.epoch;
    try {
      this.snapshot = this.cameraSnapshot(settings, position, grainSeed, flashMode, sourceExposure, aspect);
      this.emit({ phase: 'capturing' });
      this.draft = await this.ports.capture(this.snapshot);
      if (epoch !== this.epoch) { await this.clearFiles(); this.emit({ phase: 'cancelled' }); return; }
      if (this.held.length) {
        if (!await this.blendHeld()) { this.emit({ phase: 'failed', message: BLEND_FAILED }); return; }
        if (epoch !== this.epoch) { await this.clearFiles(); this.emit({ phase: 'cancelled' }); return; }
      }
      this.emit({ phase: 'rendering' });
      this.output = await this.renderAccepted(this.draft, this.snapshot, epoch);
      if (!this.output) { await this.clearFiles(); this.emit({ phase: 'cancelled' }); return; }
      this.emit({ phase: 'file-ready', output: this.output, outputSettings: this.snapshot.settings });
    } catch (error) { this.emit({ phase: 'failed', message: String(error), canRetryRender: !!this.draft }); }
    finally { this.busy = false; if (this.closed) await this.clearFiles(); }
  }
  async importPhoto(settings: CameraSettings, ports: ImportPorts): Promise<void> {
    if (this.busy || this.closed || this.draft) return;
    this.busy = true;
    const epoch = this.epoch;
    let selected: SelectedPhoto | null = null;
    try {
      // The import date is not the original EXIF capture date. Stamping starts off.
      const frozenSettings = copyCameraSettings({ ...settings, dateStamp: false });
      this.emit({ phase: 'picking' });
      selected = await ports.pick();
      if (epoch !== this.epoch) { this.emit({ phase: 'cancelled' }); return; }
      if (!selected) { this.emit({ phase: 'idle' }); return; }
      const now = new Date();
      this.snapshot = Object.freeze({ id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        capturedAt: now.toISOString(), stampDate: localStampDate(now), position: 'back',
        grainSeed: createGrainSeed(), flashMode: 'off', settings: frozenSettings });
      this.emit({ phase: 'importing' });
      this.draft = await ports.prepare(selected, this.snapshot);
      if (epoch !== this.epoch) { await this.clearFiles(); this.emit({ phase: 'cancelled' }); return; }
      this.emit({ phase: 'rendering' });
      this.output = await this.renderAccepted(this.draft, this.snapshot, epoch);
      if (!this.output) { await this.clearFiles(); this.emit({ phase: 'cancelled' }); return; }
      this.emit({ phase: 'file-ready', output: this.output, outputSettings: this.snapshot.settings });
    } catch (error) {
      if (epoch !== this.epoch) { await this.clearFiles(); this.emit({ phase: 'cancelled' }); }
      else this.emit({ phase: 'failed', message: this.draft ? '사진에 색감을 적용하지 못했어요. 보관한 사진으로 다시 시도해 주세요.'
        : error instanceof Error ? error.message : '사진을 가져오지 못했어요. 다시 골라 주세요.', canRetryRender: !!this.draft });
    } finally {
      // Picker cache ownership ends here; never delete a gallery asset or user-selected provider URI.
      try { if (selected) await ports.release(selected); }
      catch { console.warn('Picker cache cleanup failed; accepted photo retained.'); }
      finally { this.busy = false; if (this.closed) await this.clearFiles(); }
    }
  }
  async retryRender(): Promise<void> {
    if (this.busy || this.closed || !this.draft || !this.snapshot || this.output) return;
    this.busy = true;
    const epoch = this.epoch;
    try {
      this.emit({ phase: 'rendering' });
      this.output = await this.renderAccepted(this.draft, this.snapshot, epoch);
      if (!this.output) { await this.clearFiles(); this.emit({ phase: 'cancelled' }); return; }
      this.emit({ phase: 'file-ready', output: this.output, outputSettings: this.snapshot.settings });
    } catch (error) { this.emit({ phase: 'failed', message: String(error), canRetryRender: !!this.draft }); }
    finally { this.busy = false; if (this.closed) await this.clearFiles(); }
  }
  async prepareOriginal(): Promise<void> {
    if (this.busy || this.closed || !this.draft || !this.snapshot || !this.output || this.original ||
      this.state.outputSettings?.filterId === 'original' || this.state.outputSettings?.intensity === 0) return;
    this.busy = true;
    const epoch = this.epoch;
    this.emit({ ...this.state, preparingOriginal: true, originalError: undefined });
    try {
      const original = await this.ports.renderOriginal(this.draft, this.snapshot);
      if (epoch !== this.epoch) {
        await this.ports.remove(original.uri);
        this.emit({ ...this.state, preparingOriginal: false });
        return;
      }
      this.original = original;
      this.emit({ ...this.state, original, preparingOriginal: false });
    } catch {
      this.emit({ ...this.state, preparingOriginal: false,
        originalError: epoch === this.epoch ? '원본 비교를 준비하지 못했어요. 다시 시도해 주세요.' : undefined });
    } finally { this.busy = false; if (this.closed) await this.clearFiles(); }
  }
  async edit(settings: CameraSettings): Promise<boolean> {
    if (this.busy || this.closed || !this.draft || !this.snapshot || !this.output ||
      !this.state.outputSettings || this.state.phase === 'saved' || this.state.phase === 'save-uncertain') return false;
    const currentSettings = this.state.outputSettings;
    this.busy = true;
    const epoch = this.epoch;
    let applied = false;
    this.emit({ ...this.state, editing: true, editError: undefined });
    try {
      const nextSettings = copyCameraSettings(settings);
      if (cameraSettingsKey(nextSettings) === cameraSettingsKey(currentSettings)) return true;
      // Keep the capture date, grain seed, camera position and exposure immutable.
      const nextSnapshot = Object.freeze({ ...this.snapshot, settings: nextSettings });
      const next = await this.renderAccepted(this.draft, nextSnapshot, epoch, ++this.revision);
      if (!next) {
        this.emit({ ...this.state, editError: '적용이 중단됐어요. 이전 사진을 유지했어요. 다시 적용해 주세요.' });
        return false;
      }
      const previous = this.output;
      this.output = next;
      this.snapshot = nextSnapshot;
      applied = true;
      this.emit({ ...this.state, phase: 'file-ready', output: next, outputSettings: nextSettings,
        message: undefined, canRetryRender: undefined, shareError: undefined });
      // The accepted file is now owned by the controller; only the superseded file is removed.
      await this.ports.remove(previous.uri);
      return true;
    } catch {
      if (applied) console.warn('Previous photo cleanup failed; current result retained.');
      else this.emit({ ...this.state, editError: '색감을 적용하지 못했어요. 이전 사진은 유지돼요. 다시 시도해 주세요.' });
      return applied;
    } finally {
      this.busy = false;
      if (this.closed) await this.clearFiles();
      else this.emit({ ...this.state, editing: false });
    }
  }
  async save(): Promise<void> {
    if (this.busy || this.closed || !this.output || this.state.phase === 'saved' || this.state.phase === 'save-uncertain') return;
    this.busy = true;
    let attempted = false;
    try {
      this.emit({ ...this.state, phase: 'saving-gallery', output: this.output, message: undefined });
      if (this.recovery) await this.recovery.setGalleryStatus('saving-gallery', this.output);
      if (this.closed) return;
      attempted = true;
      await this.ports.save(this.output);
      let message: string | undefined;
      try { if (this.recovery) await this.recovery.setGalleryStatus('saved', this.output); }
      catch { message = '사진은 저장됐어요. 보관 기록을 갱신하지 못해 다음 실행 때 저장 여부를 다시 확인할 수 있어요.'; }
      this.emit({ ...this.state, phase: 'saved', output: this.output, message });
    } catch (error) {
      this.emit({ ...this.state, phase: attempted && this.recovery ? 'save-uncertain' : 'failed', output: this.output,
        message: attempted ? this.recovery ? '저장 완료를 확인하지 못했어요. 사진 앱을 확인해 주세요.' : `저장 실패: ${String(error)}`
          : '저장 준비를 마치지 못했어요. 사진은 보관되어 있어요. 공간을 확인한 뒤 다시 시도해 주세요.' });
    } finally { this.busy = false; if (this.closed) await this.clearFiles(); }
  }
  async resolveSave(saved: boolean): Promise<void> {
    if (this.busy || this.closed || !this.output || this.state.phase !== 'save-uncertain') return;
    this.busy = true;
    this.emit({ ...this.state, resolvingSave: true, message: undefined });
    try {
      await this.recovery?.setGalleryStatus(saved ? 'saved' : 'not-saved', this.output);
      this.emit({ ...this.state, phase: saved ? 'saved' : 'file-ready', message: undefined });
    } catch { this.emit({ ...this.state, message: '확인 내용을 보관하지 못했어요. 잠시 후 다시 시도해 주세요.' }); }
    finally {
      this.busy = false;
      if (this.closed) await this.clearFiles();
      else this.emit({ ...this.state, resolvingSave: false });
    }
  }
  async share(present: SharePort): Promise<void> {
    if (this.busy || this.closed || !this.output) return;
    this.busy = true;
    const epoch = this.epoch;
    // Sharing does not change gallery success/failure, settings or the accepted output.
    this.emit({ ...this.state, sharing: true, shareError: undefined });
    try {
      await present(this.output, () => !this.closed && epoch === this.epoch);
      // Native completion does not prove delivery to a recipient. No success toast.
    } catch {
      if (epoch === this.epoch) this.emit({ ...this.state,
        shareError: '공유창을 열지 못했어요. 사진은 그대로 있어요. 다시 시도하거나 사진 저장을 이용해 주세요.' });
    } finally {
      this.busy = false;
      if (this.closed) await this.clearFiles();
      else this.emit({ ...this.state, sharing: false });
    }
  }
}
