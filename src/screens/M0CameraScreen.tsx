import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo, AppState, Image, Linking, PanResponder, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useCameraDevice, useCameraPermission, usePhotoOutput } from 'react-native-vision-camera';
import { CaptureController, type CaptureState } from '../domain/capture/controller';
import { restoredState, type RestoredCapture } from '../domain/capture/recovery';
import { editRecovery } from '../platform/storage/editRecovery';
import { selectedFlashMode, type FlashSelection } from '../domain/capture/flash';
import { CAMERA_FILTERS, cameraSettings, cameraSettingsKey, type CameraFilterId, type CameraSettings } from '../domain/filters/cameraSettings';
import { adjacentFilterId, claimsHorizontalSwipe, swipeDirection, type SwipeDirection } from '../domain/filters/filterNavigation';
import { createGrainSeed } from '../domain/filters/grainSeed';
import { CameraPreview, type CameraPreviewHandle } from '../platform/camera/CameraPreview';
import type { MeteringState } from '../domain/capture/meteringSession';
import { nextZoomStop, pinchZoom, touchDistance, zoomLabel, type ZoomState } from '../domain/capture/zoom';
import { capturePhoto } from '../platform/camera/capturePhoto';
import { haptic } from '../platform/haptics';
import { removeDraftDirectory, removeFile } from '../platform/files/drafts';
import { saveToGallery } from '../platform/media/gallery';
import { sharePhoto } from '../platform/media/sharePhoto';
import { pickLibraryPhoto, pickLibraryPhotos, prepareLibraryPhoto, releasePickedPhoto } from '../platform/media/importPhoto';
import { BatchApplier } from '../domain/batch/batchApply';
import { BatchApplyPanel, batchSummary } from './BatchApply';
import { CameraPauseGate } from '../platform/camera/pauseGate';
import { exportOriginalComparison, exportPhoto } from '../rendering/adapters/exportPhoto';
import { combineExposures } from '../rendering/adapters/doubleExposure';
import { aspectLabel, nextAspect, shotCount, squareMaskHeight, squareViewfinder, type CaptureAspect } from '../domain/capture/aspect';
import { ROLL_EXPOSURES, rollStage } from '../domain/roll/filmRoll';
import { createFilmRollStore, rollPhotoDirectory } from '../platform/storage/filmRolls';
import { FilmRollCard, FilmRollPanel, confirmDevelop } from './FilmRoll';
import type { FilterStatus } from '../rendering/adapters/cameraLut';
import { FilterControls, FilterPickerPanel, FilterAdjustmentPanel } from './FilterControls';
import { CameraSheet } from './CameraSheet';
import { CameraDiagnosticsScreen } from './CameraDiagnosticsScreen';
import { CameraAction, FrameCorners, IconButton, ShutterButton } from './CameraControls';
import { BrandMark } from './BrandMark';
import { CameraIcon } from './CameraIcon';
import { CaptureFlash, Countdown, FilterToast } from './CameraFeedback';
import { GestureHint } from './GestureHint';
import { GestureHintStore } from '../domain/settings/gestureHints';
import { gestureHintRepository } from '../storage/gestureHintRepository';
import { CameraResultScreen } from './CameraResultScreen';
import { CameraAssistControls, CameraGrid } from './CameraAssistControls';
import { CameraMeteringControls, FocusTarget } from './CameraMeteringControls';
import { CameraMemoryControls, useCameraMemory } from './CameraMemory';
import { AppearanceControls } from './AppearanceControls';
import { OriginalComparisonControls } from './OriginalComparisonControls';
import { usePreviewComparison } from './usePreviewComparison';
import { useCameraTheme, createThemedStyles } from './ThemeProvider';
const PHOTO_SIZE = { width: 4032, height: 3024 };
const TIMER_STEPS = [0, 3, 10] as const;
// A strip waits this long before each frame when the self-timer is off, like a photo booth.
const STRIP_DELAY = 3;
type TimerSeconds = typeof TIMER_STEPS[number];
const LABELS: Record<CaptureState['phase'], string> = {
  idle: '오늘의 빛을, 오래 남을 색으로.', capturing: '순간을 담고 있어요', rendering: '사진에 색감을 입히고 있어요',
  picking: '앨범에서 사진 한 장을 골라 주세요', importing: '사진을 준비하고 있어요',
  'file-ready': '파일 준비 완료 · 아직 갤러리에 저장하지 않았어요',
  'save-uncertain': '사진 앱에서 저장 여부를 확인해 주세요',
  'saving-gallery': '갤러리에 저장 중', saved: '갤러리 저장 완료', failed: '작업 실패', cancelled: '앱 중단으로 작업을 취소했어요',
};
export function M0CameraScreen({ restored }: { restored?: RestoredCapture }) {
  const theme = useCameraTheme();
  const styles = useStyles();
  const permission = useCameraPermission();
  const { width, fontScale } = useWindowDimensions();
  // Width owns the 3:4 frame. Controls and messages must never shrink the camera.
  const [previewWidth, setPreviewWidth] = useState(width);
  const [panel, setPanel] = useState<'camera' | 'filter' | 'picker' | 'rolls' | 'batch'>();
  const [position, setPosition] = useState<'front' | 'back'>('back');
  const device = useCameraDevice(position, { physicalDevices: ['wide-angle'] });
  const memoryStore = useCameraMemory();
  const memory = useSyncExternalStore(memoryStore.subscribe, memoryStore.getSnapshot, memoryStore.getSnapshot);
  const { settings, grid } = memory.camera;
  const [flashSelection, setFlashSelection] = useState<FlashSelection>();
  const flashMode = selectedFlashMode(flashSelection, device);
  useEffect(() => { setFlashSelection(undefined); }, [device?.id, device?.hasFlash]);
  const photoOutput = usePhotoOutput({ targetResolution: PHOTO_SIZE, containerFormat: 'jpeg', quality: 0.94, qualityPrioritization: 'quality' });
  const [grainSeed, setGrainSeed] = useState(createGrainSeed);
  const [filterRevision, setFilterRevision] = useState(0);
  const [filterStatus, setFilterStatus] = useState<FilterStatus>();
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const [ready, setReady] = useState(false);
  const readyRef = useRef(false);
  const [cameraError, setCameraError] = useState<string>();
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [returning, setReturning] = useState(false);
  const [returnError, setReturnError] = useState<string>();
  const discardPending = useRef(false);
  const [cameraStopped, setCameraStopped] = useState(false);
  const [pauseGate] = useState(() => new CameraPauseGate());
  const [info, setInfo] = useState('실제 프레임 관측 대기');
  const [state, setState] = useState<CaptureState>(() => restoredState(restored));
  const preview = useRef<CameraPreviewHandle>(null);
  const [meteringState, setMeteringState] = useState<MeteringState>({ deviceId: '', ready: false, busy: false });
  const metering: MeteringState = meteringState.deviceId === device?.id ? meteringState
    : { deviceId: device?.id ?? '', ready: false, busy: false };
  // First-run gesture card; using a gesture counts as having seen it.
  const [hints] = useState(() => new GestureHintStore(gestureHintRepository));
  const hintState = useSyncExternalStore(hints.subscribe, hints.getSnapshot, hints.getSnapshot);
  useEffect(() => { void hints.load(); }, [hints]);
  const [zoomState, setZoomState] = useState<ZoomState>({ deviceId: '', value: 1 });
  const zoom: ZoomState = zoomState.deviceId === device?.id ? zoomState : { deviceId: device?.id ?? '', value: 1 };
  // Self-timer: chosen for this session only; `countdown` is the seconds left while it runs.
  const [timer, setTimer] = useState<TimerSeconds>(0);
  const [countdown, setCountdown] = useState<number>();
  const [timerNote, setTimerNote] = useState<string>();
  // Double exposure: session-only mode. The controller holds the first shot; `held` shows its guide.
  const [doubleMode, setDoubleMode] = useState(false);
  const held = !!state.exposure;
  // Capture aspect: session-only. Square masks the 3:4 viewfinder to its centred square.
  const [aspect, setAspect] = useState<CaptureAspect>('3:4');
  // Square shots and each frame of a strip use the centred square.
  const square = squareViewfinder(aspect);
  // Half frame and strip: shots in a row joined into one photo; all but the last are held like a
  // double exposure's first shot. A strip runs as a photo booth: one press, a countdown before each frame.
  const shots = shotCount(aspect);
  const half = aspect === 'half';
  const strip = aspect === 'strip';
  const heldCount = state.heldShots?.length ?? 0;
  const stripRun = useRef(false);
  const stripDelay: number = timer || STRIP_DELAY;
  const squareMask = squareMaskHeight(previewWidth);
  // Film roll: the mode is session-only; rolls persist in their own store across launches.
  const [rollMode, setRollMode] = useState(false);
  const [rolls] = useState(createFilmRollStore);
  const rollState = useSyncExternalStore(rolls.subscribe, rolls.getSnapshot, rolls.getSnapshot);
  useEffect(() => { void rolls.load(); }, [rolls]);
  const [rollNotice, setRollNotice] = useState<string>();
  const [rollBase, setRollBase] = useState<string>();
  const [now, setNow] = useState(Date.now);
  const developingRoll = rollState.rolls.some(roll => rollStage(roll, now) === 'developing');
  useEffect(() => {
    if (!developingRoll) return undefined;
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, [developingRoll]);
  useEffect(() => { if (foreground) setNow(Date.now()); }, [foreground]);
  const loadedRoll = rollState.rolls.find(roll => roll.readyAt === undefined);
  const rollLeft = ROLL_EXPOSURES - (loadedRoll?.shots.length ?? 0);
  const rollUnavailable = rollMode && rollState.phase !== 'ready';
  const comparisonContext = `${cameraSettingsKey(settings)}/${filterRevision}/${grainSeed}/${device?.id ?? 'none'}/${foreground}/${aspect}`;
  const markReady = useCallback(() => { readyRef.current = true; setReady(true); }, []);
  const markStopped = useCallback(() => { readyRef.current = false; setReady(false); }, []);
  const onRunningChange = useCallback((running: boolean) => { setCameraStopped(!running); pauseGate.setRunning(running); }, [pauseGate]);
  const showError = useCallback((error: unknown) => setCameraError(String(error)), []);
  const onCameraError = useCallback((error: Error) => { markStopped(); setCameraError(String(error)); }, [markStopped]);
  const photoOutputRef = useRef(photoOutput);
  photoOutputRef.current = photoOutput;
  // The restored session has one owner for this mounted screen, even if camera output props change.
  const [controller] = useState(() => new CaptureController({
    capture: snapshot => capturePhoto(photoOutputRef.current, snapshot), render: exportPhoto, renderOriginal: exportOriginalComparison,
    save: saveToGallery, remove: removeFile, combine: combineExposures,
  }, setState, editRecovery, restored));
  useEffect(() => {
    const sub = AppState.addEventListener('change', next => {
      setForeground(next === 'active');
      if (next !== 'active') {
        setReady(false);
        if (controller.state.phase === 'capturing' || controller.state.phase === 'importing' || controller.state.phase === 'rendering' || controller.state.preparingOriginal || controller.state.editing) controller.interrupt();
      }
    });
    return () => { sub.remove(); controller.close(); };
  }, [controller]);
  // Several album photos, one after another, while the camera is released. Independent of the capture
  // controller: nothing here becomes a draft, a result screen or a recovery record.
  const [batch] = useState(() => new BatchApplier({
    pick: async limit => { await pauseGate.wait(); return pickLibraryPhotos(limit); },
    ready: () => pauseGate.wait(),
    active: () => AppState.currentState === 'active',
    prepare: prepareLibraryPhoto,
    render: (draft, snapshot) => exportPhoto(draft, snapshot),
    save: saveToGallery,
    clear: removeDraftDirectory,
    release: releasePickedPhoto,
  }));
  const batchState = useSyncExternalStore(batch.subscribe, batch.getSnapshot, batch.getSnapshot);
  const batchActive = batchState.phase === 'picking' || batchState.phase === 'running';
  useEffect(() => () => batch.cancel(), [batch]);
  useEffect(() => {
    if (batchState.phase !== 'done') return;
    if (batchState.saved > 0) haptic('success');
    AccessibilityInfo.announceForAccessibility(batchSummary(batchState));
  }, [batchState]);
  const busy = batchActive || !!state.sharing || !!state.resolvingSave || state.phase === 'picking' || state.phase === 'importing' || state.phase === 'capturing' || state.phase === 'rendering' || state.phase === 'saving-gallery';
  const importing = state.phase === 'picking' || state.phase === 'importing' || !!state.imported;
  const canCapture = ['idle', 'cancelled'].includes(state.phase);
  const resultOpen = !!state.output;
  const overlayOpen = diagnosticsOpen || resultOpen;
  const assistDisabled = !permission.hasPermission || !device || !ready || !foreground || !!cameraError ||
    busy || !canCapture || overlayOpen || returning || memory.switching;
  // Error/missing-device states still allow selecting the other camera for recovery.
  const flipDisabled = busy || metering.busy || !canCapture || returning || !foreground || overlayOpen ||
    memory.switching || (!!device && permission.hasPermission && !ready && !cameraError);
  const hasStyle = settings.filterId !== 'original' && settings.intensity > 0;
  const comparisonAvailable = hasStyle && permission.hasPermission && !!device && ready && foreground &&
    !cameraError && !busy && canCapture && !overlayOpen && !returning;
  const comparison = usePreviewComparison(settings, comparisonContext, comparisonAvailable);
  const filterRequestKey = comparison.requestKey;
  const currentFilterStatus = filterStatus?.key === filterRequestKey ? filterStatus : undefined;
  const filterReady = currentFilterStatus?.phase === 'ready';
  const captureUnavailable = !permission.hasPermission || !device || !ready ||
    !foreground || !!cameraError || busy || !canCapture || overlayOpen || returning || comparison.active || !metering.ready || metering.busy || panel !== undefined;
  const shutterDisabled = captureUnavailable || !filterReady || rollUnavailable;
  const shutterStatus = busy ? 'processing' : captureUnavailable || currentFilterStatus?.phase === 'error'
    ? 'unavailable' : filterReady ? 'ready' : 'preparing';
  const meteringDisabled = assistDisabled || comparison.active;
  const applySettings = (next: CameraSettings) => {
    if (memoryStore.setSettings(next)) setFilterRevision(value => value + 1);
  };
  const selectFilter = (id: CameraFilterId) => {
    // One tick per new look, whether it came from a swipe, the strip or the picker.
    if (id !== settings.filterId) haptic('select');
    applySettings(cameraSettings(id));
  };
  const openSettings = () => { void Linking.openSettings().catch(showError); };
  const closeDiagnostics = useCallback(() => {
    setReady(false); setDiagnosticsOpen(false); setFilterRevision(value => value + 1);
    if (permission.hasPermission && device && foreground && !cameraError) setCameraStopped(false);
  }, [permission.hasPermission, device, foreground, cameraError]);
  const discardAndReturn = async () => {
    if (discardPending.current || controller.state.sharing || controller.state.resolvingSave || controller.state.preparingOriginal || controller.state.editing || ['picking', 'importing', 'capturing', 'rendering', 'saving-gallery'].includes(controller.state.phase)) return;
    discardPending.current = true; setReturning(true); setReturnError(undefined);
    setReady(false); setFilterRevision(value => value + 1);
    if (permission.hasPermission && device && foreground && !cameraError) setCameraStopped(false);
    try { await controller.discard(); setGrainSeed(createGrainSeed()); }
    catch { setReturnError('보관한 사진을 정리하지 못했어요. 사진은 유지돼요. 다시 시도해 주세요.'); }
    finally { discardPending.current = false; setReturning(false); }
  };
  useEffect(() => {
    if (panel !== 'rolls' || rollBase) return;
    void rollPhotoDirectory().then(setRollBase, () => setRollNotice('필름 보관함을 열지 못했어요. 앱을 다시 열어 주세요.'));
  }, [panel, rollBase]);
  const controlsHidden = overlayOpen || panel !== undefined;
  const settingsDisabled = busy || !canCapture || returning || memory.switching;
  // Sideways drags on the viewfinder step through the same order as the quick strip.
  const swipeEnabled = !settingsDisabled && foreground && !controlsHidden;
  const swipe = useRef<{ enabled: boolean; move(direction: SwipeDirection): void }>({ enabled: false, move: () => undefined });
  swipe.current = { enabled: swipeEnabled, move: direction => {
    const next = adjacentFilterId(settings.filterId, direction);
    if (!swipeEnabled || !next) return;
    selectFilter(next);
    void hints.dismiss();
    AccessibilityInfo.announceForAccessibility(CAMERA_FILTERS.find(filter => filter.id === next)?.name ?? '');
  } };
  // Two fingers on the viewfinder zoom; the same responder owns both gestures so they cannot fight.
  const zoomEnabled = !meteringDisabled && !!zoom.range && !controlsHidden;
  const pinch = useRef({ enabled: false, value: 1 });
  pinch.current = { enabled: zoomEnabled, value: zoom.value };
  const gesture = useRef<{ start?: { distance: number; zoom: number }; pinched: boolean }>({ pinched: false });
  const [swipeResponder] = useState(() => PanResponder.create({
    // Claimed on move only, so a tap still reaches the focus target underneath.
    onMoveShouldSetPanResponder: (event, move) => (pinch.current.enabled && event.nativeEvent.touches.length === 2) ||
      (swipe.current.enabled && claimsHorizontalSwipe(move.dx, move.dy)),
    onPanResponderGrant: () => { gesture.current = { pinched: false }; },
    onPanResponderMove: event => {
      const [first, second, extra] = event.nativeEvent.touches;
      if (!first || !second || extra || !pinch.current.enabled) { gesture.current.start = undefined; return; }
      const distance = touchDistance(first, second);
      // The start is taken again whenever the second finger returns, so zoom never jumps.
      const start = gesture.current.start ??= { distance, zoom: pinch.current.value };
      if (!gesture.current.pinched) void hints.dismiss();
      gesture.current.pinched = true;
      preview.current?.zoom(pinchZoom(start.zoom, start.distance, distance));
    },
    onPanResponderTerminationRequest: () => true,
    onPanResponderRelease: (_event, move) => {
      // A gesture that zoomed is never also a filter swipe.
      if (gesture.current.pinched) return;
      const direction = swipeDirection(move.dx, move.dy, move.vx);
      if (direction) swipe.current.move(direction);
    },
  }));
  const fire = () => {
    const exposure = preview.current?.captureExposure();
    if (shutterDisabled || !exposure) return false;
    haptic('shutter');
    const heldBefore = controller.state.heldShots?.length ?? 0;
    const holding = doubleMode ? heldBefore === 0 : heldBefore < shots - 1;
    setRollNotice(undefined);
    const keep = async (output: Parameters<typeof rolls.addShot>[0], snapshot: Parameters<typeof rolls.addShot>[1]) => {
      const result = await rolls.addShot(output, snapshot);
      const message = result.sent ? `${ROLL_EXPOSURES}장을 다 찍었어요. 현상을 맡겼어요.` : `필름에 담았어요 · ${result.remaining}장 남음`;
      setRollNotice(message); AccessibilityInfo.announceForAccessibility(message);
    };
    // The last frame of a strip ends the run whatever happens to it.
    if (!holding) stripRun.current = false;
    const task: Promise<unknown> = holding ? controller.holdShot(settings, position, grainSeed, flashMode, exposure, doubleMode ? 2 : shots)
      // Each frame on the roll gets its own grain, light leak and dust, as on real film.
      : rollMode ? controller.captureToRoll(settings, position, grainSeed, flashMode, exposure, aspect, keep)
        .then(kept => { if (kept) setGrainSeed(createGrainSeed()); })
      : controller.capture(settings, position, grainSeed, flashMode, exposure, aspect);
    void task.then(() => {
      if (controller.state.phase === 'cancelled') setGrainSeed(createGrainSeed());
      if (!holding) return;
      const kept = (controller.state.heldShots?.length ?? 0) > heldBefore;
      if (strip) {
        // A frame that was not kept stops the booth; the shots so far stay for the next press.
        if (!kept) { stripRun.current = false; return; }
        const next = heldBefore + 2;
        AccessibilityInfo.announceForAccessibility(stripRun.current
          ? `${heldBefore + 1}번째 컷을 담았어요. ${stripDelay}초 뒤에 ${next}번째 컷을 찍어요.`
          : `${heldBefore + 1}번째 컷을 담았어요. 셔터를 누르면 ${next}번째 컷을 찍어요.`);
        if (stripRun.current) setCountdown(stripDelay);
        return;
      }
      if (kept) AccessibilityInfo.announceForAccessibility(half
        ? '첫 번째 컷을 담았어요. 옆에 붙일 두 번째 컷을 찍어 주세요.' : '첫 번째 컷을 담았어요. 겹쳐 찍을 두 번째 컷을 찍어 주세요.');
    });
    return true;
  };
  // Focusing or a look still loading only delays the timer's shot; these end the countdown.
  const countdownBlocked = !permission.hasPermission || !device || !foreground || !!cameraError || busy || !canCapture ||
    overlayOpen || returning || comparison.active || panel !== undefined;
  const shutter = useRef(fire);
  shutter.current = fire;
  useEffect(() => {
    if (countdown === undefined) return undefined;
    if (countdownBlocked) { setCountdown(undefined); stripRun.current = false; return undefined; }
    const id = setTimeout(() => {
      if (countdown > 1) { haptic('select'); setCountdown(countdown - 1); return; }
      setCountdown(undefined);
      // No photo was taken, so say so instead of ending silently.
      if (!shutter.current()) {
        stripRun.current = false;
        setTimerNote('타이머 촬영을 시작하지 못했어요. 다시 눌러 주세요.');
        AccessibilityInfo.announceForAccessibility('타이머 촬영을 시작하지 못했어요.');
      }
    }, 1000);
    return () => clearTimeout(id);
  }, [countdown, countdownBlocked]);
  const pressShutter = () => {
    setTimerNote(undefined);
    if (countdown !== undefined) {
      setCountdown(undefined);
      const stopped = stripRun.current;
      stripRun.current = false;
      AccessibilityInfo.announceForAccessibility(stopped ? '네컷 촬영을 멈췄어요. 찍은 컷은 그대로예요. 셔터를 누르면 이어서 찍어요.' : '타이머를 취소했어요.');
      return;
    }
    if (strip && !doubleMode) {
      if (shutterDisabled) return;
      stripRun.current = true;
      haptic('select'); setCountdown(stripDelay);
      AccessibilityInfo.announceForAccessibility(`네컷을 찍어요. ${stripDelay}초마다 ${shots - heldCount}컷을 이어서 찍어요. 셔터를 다시 누르면 멈춰요.`);
      return;
    }
    if (timer === 0) { fire(); return; }
    if (shutterDisabled) return;
    haptic('select'); setCountdown(timer);
    AccessibilityInfo.announceForAccessibility(`${timer}초 뒤에 촬영해요. 셔터를 다시 누르면 취소돼요.`);
  };
  const importDisabled = settingsDisabled || !foreground || diagnosticsOpen || metering.busy || held;
  const importPhoto = () => {
    if (importDisabled || discardPending.current) return;
    setPanel(undefined); setReady(false);
    void controller.importPhoto(settings, {
      pick: async () => { await pauseGate.wait(); return pickLibraryPhoto(); },
      prepare: async (photo, snapshot) => { await pauseGate.wait(); return prepareLibraryPhoto(photo, snapshot); },
      release: releasePickedPhoto,
    }).finally(() => { setReady(false); setFilterRevision(value => value + 1); });
  };
  const flashLabel = flashMode === 'off' ? '끔' : flashMode === 'auto' ? '자동' : '켬';
  const exposureLabel = metering.exposure === undefined ? undefined
    : `${metering.unit === 'step' ? '노출' : 'EV'} ${metering.exposure > 0 ? '+' : ''}${metering.unit === 'step'
      ? `${metering.exposure} 단계` : metering.exposure.toFixed(1)}`;
  return <>
    <View style={styles.page} accessibilityElementsHidden={controlsHidden}
      importantForAccessibility={controlsHidden ? 'no-hide-descendants' : 'auto'}>
      <View style={styles.header}>
        <View style={styles.toolbarGroup}>
          <IconButton icon={flashMode === 'off' ? 'flashOff' : 'flash'}
            label={`플래시 ${flashLabel}, 눌러 모드 변경`} badge={flashMode === 'auto' ? 'A' : undefined}
            hint={device?.hasFlash ? '끔, 자동, 켬 순서로 바뀌어요.' : '이 카메라는 플래시를 지원하지 않아요.'}
            selected={flashMode !== 'off'} disabled={assistDisabled || !device?.hasFlash}
            onPress={() => {
              if (!assistDisabled && device?.hasFlash) setFlashSelection({ deviceId: device.id,
                mode: flashMode === 'off' ? 'auto' : flashMode === 'auto' ? 'on' : 'off' });
            }} />
          <Pressable accessibilityRole="switch" accessibilityLabel="격자 안내선"
            accessibilityState={{ checked: grid, disabled: assistDisabled }} disabled={assistDisabled}
            onPress={memoryStore.toggleGrid} style={({ pressed }) => [styles.toolbarAction, grid && styles.toolbarSelected, pressed && styles.pressed,
              assistDisabled && styles.disabled]}>
            <CameraIcon name="grid" size={21} color={grid ? theme.accent : theme.secondary} />
          </Pressable>
        </View>
        <BrandMark />
        <View style={[styles.toolbarGroup, styles.toolbarEnd]}>
          <IconButton icon="album" label="앨범 사진 가져오기" hint="사진 한 장에 필터를 적용하고 새 JPEG로 저장해요." disabled={importDisabled} onPress={importPhoto} />
          <IconButton icon="settings" label={memory.error ? '촬영 설정, 설정 기억 확인 필요' : '촬영 설정'}
            badge={memory.error ? '!' : undefined} disabled={settingsDisabled} onPress={() => setPanel('camera')} />
        </View>
      </View>
      <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
        <View style={styles.viewfinderArea} onLayout={event => {
          setPreviewWidth(Math.max(1, event.nativeEvent.layout.width));
        }}>
          <View style={styles.previewContent}>
            {!permission.hasPermission ? <View style={[styles.emptyFrame, { minHeight: previewWidth * 4 / 3 }]}>
              <BrandMark size={40} arrive />
              <Text style={styles.welcome}>오늘의 빛을,{"\n"}오래 남을 색으로</Text>
              <Text style={styles.text}>눈앞의 순간에 색감을 더해 보세요.</Text>
              {permission.canRequestPermission
                ? <CameraAction primary label="카메라 시작" onPress={() => { void permission.requestPermission().catch(showError); }} />
                : <CameraAction primary label="설정에서 카메라 허용" onPress={openSettings} />}
              <CameraAction icon="album" label="앨범 사진 편집" disabled={importDisabled} onPress={importPhoto} />
            </View> : !device ? <View style={[styles.emptyFrame, { minHeight: previewWidth * 4 / 3 }]}>
              <Text style={styles.welcome}>카메라를 찾지 못했어요</Text>
              <Text style={styles.text}>아래 전환 버튼으로 다른 카메라를 선택해 주세요.</Text>
              <CameraAction icon="album" label="앨범 사진 편집" disabled={importDisabled} onPress={importPhoto} />
            </View> : <View style={styles.viewfinder} {...swipeResponder.panHandlers}>
              {/* A device key would recreate the session while reusing its photo output (iOS teardown abort). */}
              <CameraPreview ref={preview} device={device} photoOutput={photoOutput}
                controlsEnabled={!meteringDisabled} onMetering={setMeteringState}
                active={foreground && !cameraError && !overlayOpen && !importing && !batchActive} settings={comparison.previewSettings} grainSeed={grainSeed}
                square={square} filterRequestKey={filterRequestKey}
                onFilterStatus={setFilterStatus} onReady={markReady} onStopped={markStopped}
                onRunningChange={onRunningChange} onError={onCameraError} onInfo={setInfo} onZoom={setZoomState} />
              {/* A composition guide only: the saved photo blends both raw shots, then applies the look. */}
              {state.exposure ? <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants"
                style={StyleSheet.absoluteFill}>
                {/* Half frame shows the first frame small, where it will sit; a strip shows its frames in a row;
                    a double exposure overlays the first shot. */}
                {strip ? <View style={styles.stripThumbs}>
                  {(state.heldShots ?? []).map(shot => <Image key={shot.uri} source={{ uri: shot.uri }} resizeMode="cover" style={styles.stripThumb} />)}
                </View> : <Image source={{ uri: state.exposure.uri }} resizeMode="cover" style={half ? styles.halfThumb : styles.ghost} />}
              </View> : null}
              {square ? <>
                <View pointerEvents="none" style={[styles.squareMask, { top: 0, height: squareMask }]} />
                <View pointerEvents="none" style={[styles.squareMask, { bottom: 0, height: squareMask }]} />
              </> : null}
              <View pointerEvents="none" style={square ? [styles.squareRegion, { top: squareMask, bottom: squareMask }] : StyleSheet.absoluteFill}>
                {grid ? <CameraGrid /> : null}
                <FrameCorners />
              </View>
              <Pressable accessible={false} importantForAccessibility="no" style={StyleSheet.absoluteFill}
                disabled={meteringDisabled || !metering.ready || metering.busy || !metering.focusSupported}
                onPress={event => { haptic('focus'); void preview.current?.focus({ x: event.nativeEvent.locationX / previewWidth,
                  y: event.nativeEvent.locationY / (previewWidth * 4 / 3) }); }} />
              <FocusTarget state={metering} />
              <FilterToast id={settings.filterId} />
              <GestureHint zoom={!!zoom.range} onDismiss={() => { void hints.dismiss(); }}
                visible={hintState === 'pending' && ready && filterReady && foreground && !controlsHidden &&
                  state.phase === 'idle' && countdown === undefined && !comparison.active} />
              <CaptureFlash active={state.phase === 'capturing'} />
              <Countdown seconds={countdown} />
              <View pointerEvents="none" style={styles.frameLabel}>
                <Text style={styles.badge}>{comparison.active ? filterReady ? '원본 비교' : '원본 전환 중' : half ? `하프 ${held ? '2/2' : '1/2'}` : strip ? `네컷 ${Math.min(heldCount + 1, shots)}/${shots}` : aspect}</Text>
                {exposureLabel ? <Text style={styles.badge}>{exposureLabel}</Text> : null}
              </View>
              <View pointerEvents="box-none" style={styles.filterNotice}>
                {currentFilterStatus?.phase === 'error' ? <Pressable accessibilityRole="button"
                  accessibilityLabel="색감을 불러오지 못했어요. 해결 방법 열기" style={styles.filterError}
                  onPress={() => setPanel('filter')}>
                  <Text style={styles.filterNoticeText}>색감을 불러오지 못했어요 · 해결 ›</Text>
                </Pressable> : !filterReady && !comparison.active ? <Text pointerEvents="none"
                  accessibilityLiveRegion="polite" style={styles.filterNoticeText}>
                  {currentFilterStatus?.phase === 'applying' ? '색감을 적용하고 있어요…' : '색감 준비 중…'}
                </Text> : null}
              </View>
              {panel === undefined ? <View pointerEvents="box-none" style={styles.frameTools}>
                {zoom.range ? <Pressable accessibilityRole="button" accessibilityLabel={`줌 ${zoomLabel(zoom.value)}`}
                  accessibilityHint="1배와 2배를 오가요. 화면을 두 손가락으로 벌려도 확대돼요."
                  accessibilityState={{ disabled: !zoomEnabled }} disabled={!zoomEnabled}
                  onPress={() => { haptic('select'); preview.current?.zoom(nextZoomStop(zoom.value, zoom.range!)); }}
                  style={({ pressed }) => [styles.frameTool, pressed && styles.pressed, !zoomEnabled && styles.disabled]}>
                  <Text style={[styles.frameToolText, zoom.value > zoom.range.min && { color: theme.accent }]}>{zoomLabel(zoom.value)}</Text>
                </Pressable> : <View />}
                <View style={styles.frameToolGroup}>
                  <Pressable accessibilityRole="button"
                    accessibilityLabel={rollMode ? `필름 롤 켜짐, ${rollLeft}장 남음` : '필름 롤 꺼짐'}
                    accessibilityHint={rollMode ? '다시 누르면 찍은 사진을 바로 보는 방식으로 돌아가요.'
                      : '켜면 찍은 사진이 바로 보이지 않고 24장 롤에 쌓여요. 현상이 끝나면 볼 수 있어요.'}
                    accessibilityState={{ disabled: settingsDisabled || countdown !== undefined }}
                    disabled={settingsDisabled || countdown !== undefined}
                    onPress={() => {
                      haptic('select'); setRollNotice(undefined);
                      setRollMode(value => !value);
                      AccessibilityInfo.announceForAccessibility(rollMode ? '필름 롤을 껐어요.' : `필름 롤을 켰어요. ${rollLeft}장 남았어요.`);
                    }}
                    style={({ pressed }) => [styles.frameTool, pressed && styles.pressed,
                      (settingsDisabled || countdown !== undefined) && styles.disabled]}>
                    <Text style={[styles.frameToolText, rollMode && { color: theme.accent }]}>{rollMode ? `필름 ${rollLeft}` : '필름'}</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel={`화면 비율 ${aspect === '1:1' ? '정사각형' : half ? '하프, 두 컷을 한 장에' : strip ? '네컷, 네 컷을 세로 한 장에' : '3:4'}`}
                    accessibilityHint="3:4, 정사각형, 하프, 네컷을 차례로 바꿔요. 저장 사진도 같은 모양이 돼요."
                    accessibilityState={{ disabled: settingsDisabled || countdown !== undefined }}
                    disabled={settingsDisabled || countdown !== undefined}
                    onPress={() => {
                      haptic('select');
                      const next = nextAspect(aspect);
                      // A held first frame belongs to the format it was taken for.
                      if (held) void controller.releaseExposure();
                      if (shotCount(next) > 1) setDoubleMode(false);
                      setAspect(next);
                      AccessibilityInfo.announceForAccessibility(next === '1:1' ? '정사각형으로 찍어요.'
                        : next === 'half' ? '하프로 찍어요. 두 컷이 나란히 한 장이 돼요.'
                        : next === 'strip' ? '네컷으로 찍어요. 셔터를 한 번 누르면 네 컷을 이어서 찍어 세로 한 장에 담아요.' : '3:4로 찍어요.');
                    }}
                    style={({ pressed }) => [styles.frameTool, pressed && styles.pressed,
                      (settingsDisabled || countdown !== undefined) && styles.disabled]}>
                    <Text style={[styles.frameToolText, aspect !== '3:4' && { color: theme.accent }]}>{aspectLabel(aspect)}</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button"
                    accessibilityLabel={!doubleMode ? '이중 노출 꺼짐' : held ? '이중 노출, 두 번째 컷 차례' : '이중 노출, 첫 번째 컷 차례'}
                    accessibilityHint={!doubleMode ? '켜면 두 컷을 한 장에 겹쳐 찍어요.' : held ? '누르면 첫 번째 컷을 지우고 다시 찍어요.' : '다시 누르면 이중 노출을 꺼요.'}
                    accessibilityState={{ disabled: settingsDisabled || countdown !== undefined }}
                    disabled={settingsDisabled || countdown !== undefined}
                    onPress={() => {
                      haptic('select');
                      if (held && doubleMode) { void controller.releaseExposure(); AccessibilityInfo.announceForAccessibility('첫 번째 컷을 지웠어요.'); return; }
                      if (!doubleMode && shots > 1) {
                        // The two pair modes do not mix: double exposure returns to 3:4.
                        if (held) void controller.releaseExposure();
                        setAspect('3:4');
                      }
                      setDoubleMode(value => !value);
                    }}
                    style={({ pressed }) => [styles.frameTool, pressed && styles.pressed,
                      (settingsDisabled || countdown !== undefined) && styles.disabled]}>
                    <Text style={[styles.frameToolText, doubleMode && { color: theme.accent }]}>{!doubleMode ? '이중' : held ? '이중 2/2' : '이중 1/2'}</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel={timer === 0 ? '타이머 꺼짐' : `타이머 ${timer}초`}
                    accessibilityHint="끔, 3초, 10초 순서로 바뀌어요."
                    accessibilityState={{ disabled: settingsDisabled || countdown !== undefined }}
                    disabled={settingsDisabled || countdown !== undefined}
                    onPress={() => { haptic('select'); setTimerNote(undefined);
                      setTimer(TIMER_STEPS[(TIMER_STEPS.indexOf(timer) + 1) % TIMER_STEPS.length]!); }}
                    style={({ pressed }) => [styles.frameTool, pressed && styles.pressed,
                      (settingsDisabled || countdown !== undefined) && styles.disabled]}>
                    <Text style={[styles.frameToolText, timer > 0 && { color: theme.accent }]}>{timer === 0 ? '타이머' : `${timer}초`}</Text>
                  </Pressable>
                </View>
              </View> : null}
            </View>}
          </View>
        </View>
        <View style={styles.deck}>
          <FilterControls settings={settings} disabled={settingsDisabled} onSelect={selectFilter}
            onBrowse={() => { if (!settingsDisabled) setPanel('picker'); }} onOpen={() => setPanel('filter')} />
          <FilmRollCard rolls={rollState.rolls} now={now} rollMode={rollMode} disabled={settingsDisabled || rollState.phase !== 'ready'}
            onOpen={() => setPanel('rolls')} onDevelop={roll => confirmDevelop(roll, () => {
              void rolls.develop(roll.id).then(() => setRollNotice('현상을 맡겼어요. 끝나면 필름 보관함에서 볼 수 있어요.'),
                () => setRollNotice('현상을 맡기지 못했어요. 다시 시도해 주세요.'));
            })} />
          {rollMode && rollState.phase === 'error' ? <Text accessibilityRole="alert" style={styles.error}>
            필름 보관함을 열지 못해 필름 모드로 찍을 수 없어요. 앱을 다시 열어 주세요.</Text> : null}
          {cameraError ? <View style={styles.notice}>
            <Text accessibilityRole="alert" style={styles.error}>{cameraError}</Text>
            <CameraAction label="카메라 다시 연결" onPress={() => { setReady(false); setCameraError(undefined); setFilterRevision(value => value + 1); }} />
          </View> : null}
          {metering.error ? <Pressable accessibilityRole="button" accessibilityLabel={`${metering.error} 촬영 설정 열기`}
            style={styles.notice} onPress={() => setPanel('camera')}><Text style={styles.error}>{metering.error} ›</Text></Pressable> : null}
          {state.message && !resultOpen ? <Text accessibilityRole="alert" style={styles.error}>{state.message}</Text> : null}
          {returnError && !resultOpen ? <Text accessibilityRole="alert" style={styles.error}>{returnError}</Text> : null}
          {state.phase === 'failed' && state.canRetryRender && !resultOpen ? <CameraAction
            label="보관한 원본으로 다시 처리" disabled={busy || !foreground || returning} onPress={() => {
              void controller.retryRender().then(() => {
                if (controller.state.phase === 'cancelled') setGrainSeed(createGrainSeed());
              });
            }} /> : null}
          {state.phase === 'failed' && !resultOpen ? <CameraAction label="카메라로 돌아가기"
            disabled={busy || returning} onPress={() => { void discardAndReturn(); }} /> : null}
        </View>
      </ScrollView>
      <View style={styles.captureRow}>
        <Pressable accessibilityRole="switch" accessibilityLabel="원본 비교" accessibilityHint="미리보기만 원본으로 바꿔요. 다시 누르면 색감으로 돌아가요."
          accessibilityState={{ checked: comparison.pinned, disabled: !comparisonAvailable }} disabled={!comparisonAvailable}
          onPress={comparison.toggle} style={({ pressed }) => [styles.sideControl, pressed && styles.pressed,
            !comparisonAvailable && styles.disabled, comparison.active && styles.selected]}>
          <CameraIcon name="compare" size={26} color={comparison.active ? theme.accent : theme.text} />
          {comparison.active ? <View style={[styles.activeDot, { backgroundColor: theme.accent }]} /> : null}
        </Pressable>
        {/* While the timer runs the shutter stays pressable: a second press cancels it. */}
        <ShutterButton status={countdown !== undefined ? 'ready' : shutterStatus} counting={countdown !== undefined} onPress={pressShutter} />
        <Pressable accessibilityRole="button" accessibilityLabel={position === 'back' ? '전면 카메라로 전환' : '후면 카메라로 전환'}
          disabled={flipDisabled} accessibilityState={{ disabled: flipDisabled }}
          onPress={() => {
            if (flipDisabled || (device && permission.hasPermission && !cameraError && !readyRef.current)) return;
            // Close synchronously too: two taps may arrive before React renders disabled.
            markStopped(); setCameraError(undefined); setFlashSelection(undefined); setCountdown(undefined);
            setPosition(value => value === 'back' ? 'front' : 'back');
          }}
          style={({ pressed }) => [styles.sideControl, pressed && styles.pressed,
            flipDisabled && styles.disabled]}>
          <CameraIcon name="flip" size={28} />
        </Pressable>
      </View>
      <Text accessibilityLiveRegion="polite" numberOfLines={2} style={[styles.captureStatus, { height: 32 * fontScale }]}>
        {countdown !== undefined ? strip && !doubleMode ? `네컷 ${Math.min(heldCount + 1, shots)}/${shots} · 셔터를 다시 누르면 멈춰요` : '셔터를 다시 누르면 타이머를 취소해요'
          : comparison.active ? '원본 비교 중 · 비교를 끄면 촬영할 수 있어요' : metering.busy ? metering.message
          : state.phase !== 'idle' ? LABELS[state.phase] : timerNote ?? rollNotice ?? (strip
            ? held ? `네컷 · ${heldCount}컷 담음 · 셔터를 누르면 이어서 찍어요` : `네컷 · 셔터를 한 번 누르면 ${stripDelay}초마다 네 컷을 찍어요`
            : half
            ? held ? '하프 · 두 번째 컷이 첫 컷 옆에 붙어요' : '하프 · 두 컷을 나란히 한 장에 담아요. 첫 번째 컷을 찍어 주세요'
            : doubleMode
            ? held ? '이중 노출 · 두 번째 컷이 첫 컷 위에 겹쳐져요' : '이중 노출 · 첫 번째 컷을 찍어 주세요'
            : rollMode ? `필름 롤 · ${rollLeft}장 남음 · 현상 전에는 사진이 보이지 않아요` : ' ')}
      </Text>
    </View>
    {panel && !overlayOpen ? <CameraSheet title={panel === 'camera' ? '촬영 설정' : panel === 'picker' ? '필터' : panel === 'rolls' ? '필름 보관함' : panel === 'batch' ? '여러 장에 적용' : '나의 색감'}
      previewVisible={panel === 'picker'} onClose={() => {
      // Closing during a batch asks it to stop after the current photo; the sheet stays to show the result.
      if (batch.running) { batch.cancel(); return; }
      if (panel === 'batch') batch.reset();
      comparison.release(); setPanel(undefined);
    }}>
      {panel === 'camera' ? <>
        {permission.hasPermission && device ? <>
          <CameraAssistControls grid={grid} flashMode={flashMode} hasFlash={device.hasFlash} disabled={assistDisabled}
            onGrid={memoryStore.toggleGrid} onFlash={mode => {
              if (!assistDisabled && device.hasFlash) setFlashSelection({ deviceId: device.id, mode });
            }} />
          <CameraMeteringControls state={metering} disabled={meteringDisabled}
            onFocusCenter={() => { void preview.current?.focus({ x: 0.5, y: 0.5 }); }}
            onExposure={value => { void preview.current?.expose(value); }}
            onReconnect={() => { void preview.current?.reconnectMetering(); }} />
        </> : <Text style={styles.info}>카메라를 허용하면 격자·플래시·노출을 조절할 수 있어요.</Text>}
        <CameraMemoryControls disabled={settingsDisabled || !foreground} />
        <AppearanceControls disabled={settingsDisabled || !foreground} />
        <Text style={styles.info}>사진은 기기 안에서만 처리해요.</Text>
        {__DEV__ ? <CameraAction label="개발 진단" disabled={busy || !foreground || returning} onPress={() => {
          if (!__DEV__ || !foreground || discardPending.current || ['picking', 'importing', 'capturing', 'rendering', 'saving-gallery'].includes(controller.state.phase)) return;
          setPanel(undefined); setReady(false); setDiagnosticsOpen(true);
        }} /> : null}
      </> : panel === 'batch' ? <BatchApplyPanel settings={settings} state={batchState}
        disabled={batchActive || importDisabled}
        onStart={look => { if (!batch.running && !importDisabled && !discardPending.current) { setReady(false); void batch.run(look).finally(() => { setReady(false); setFilterRevision(value => value + 1); }); } }}
        onStop={() => batch.cancel()} onAgain={() => batch.reset()} />
      : panel === 'rolls' ? <FilmRollPanel rolls={rollState.rolls} now={now} base={rollBase}
        onReveal={roll => { haptic('success'); void rolls.reveal(roll.id).catch(() => undefined); }}
        onSave={async (roll, shot) => {
          if (!rollBase) throw new Error('ROLL_DIRECTORY');
          await saveToGallery({ uri: rollBase + shot.name, width: shot.width, height: shot.height, bytes: shot.bytes });
          haptic('success');
          // The gallery already has it; a failed record only means the button may offer saving again.
          await rolls.markSaved(roll.id, shot.name).catch(() => undefined);
        }}
        onDelete={roll => { void rolls.deleteRoll(roll.id).catch(() => setRollNotice('롤을 지우지 못했어요. 다시 시도해 주세요.')); }} />
      : panel === 'picker' ? <FilterPickerPanel compact settings={settings} disabled={settingsDisabled || !foreground} onSelect={selectFilter} /> : <>
        {currentFilterStatus?.phase === 'error' ? <View style={styles.notice}>
          <Text accessibilityRole="alert" style={styles.error}>{currentFilterStatus.message}</Text>
          <CameraAction label="색감 다시 불러오기" disabled={settingsDisabled} onPress={() => setFilterRevision(value => value + 1)} />
          <CameraAction label="원본으로 전환" disabled={settingsDisabled} onPress={() => selectFilter('original')} />
        </View> : null}
        <FilterAdjustmentPanel settings={settings} disabled={settingsDisabled || !foreground} onSelect={selectFilter}
          onRecipe={next => {
            if (settingsDisabled || !foreground) return;
            applySettings(next);
          }}
          onIntensity={intensity => {
            applySettings({ ...settings, intensity });
          }} onTexture={(control, value) => {
            applySettings({ ...settings, [control]: value });
          }} onAdjust={patch => {
            applySettings({ ...settings, ...patch });
          }} onDateStamp={dateStamp => {
            applySettings({ ...settings, dateStamp });
          }} onReset={() => selectFilter(settings.filterId)} />
        <CameraAction icon="album" label="앨범 사진 여러 장에 적용" disabled={importDisabled}
          onPress={() => { if (!importDisabled) { batch.reset(); setPanel('batch'); } }} />
        {settings.filterId === 'retro-digital' || settings.filterId === 'retro-film' ? <>
          <Text style={styles.info}>{settings.filterId === 'retro-digital'
            ? '부드러운 실내 빛에서 디카의 색감을 만나보세요.'
            : device?.hasFlash
              ? '플래시를 켜면 촬영 순간 인물에 빛을 더해요.'
              : '직광 플래시 스냅은 플래시를 지원하는 후면 카메라에서 사용할 수 있어요.'}</Text>
          {device?.hasFlash ? <CameraAction icon={flashMode === 'on' ? 'flash' : 'flashOff'}
            label={flashMode === 'on' ? '플래시 켜짐 · 끄기' : flashMode === 'auto' ? '플래시 자동 · 항상 켜기' : '스냅 플래시 켜기'}
            disabled={assistDisabled} primary={flashMode === 'on'} onPress={() => {
              if (!assistDisabled && device.hasFlash) {
                setFlashSelection({ deviceId: device.id, mode: flashMode === 'on' ? 'off' : 'on' });
              }
            }} /> : null}
        </> : null}
        {hasStyle ? <OriginalComparisonControls active={comparison.active} pinned={comparison.pinned}
          disabled={!comparisonAvailable} ready={filterReady} onHold={comparison.hold}
          onRelease={comparison.release} onToggle={comparison.toggle} /> : null}
      </>}
    </CameraSheet> : null}
    {state.output ? <CameraResultScreen state={state} output={state.output} settings={state.outputSettings ?? settings} foreground={foreground}
      onResolveSave={saved => { void controller.resolveSave(saved); }}
      returning={returning} returnError={returnError} onReturn={() => { void discardAndReturn(); }}
      onSave={() => { if (!discardPending.current) void controller.save(); }}
      onShare={() => { if (!discardPending.current && foreground) void controller.share(sharePhoto); }}
      onPrepareOriginal={() => { if (!discardPending.current && foreground) void controller.prepareOriginal(); }}
      onEdit={nextSettings => discardPending.current || !foreground ? Promise.resolve(false) : controller.edit(nextSettings)}
      onSettings={() => { void Linking.openSettings().catch(error => setReturnError(String(error))); }} /> : null}
    {__DEV__ && diagnosticsOpen ? <CameraDiagnosticsScreen frameInfo={info} settings={settings} grainSeed={grainSeed}
      filterPhase={currentFilterStatus?.phase ?? '미리보기 대기'} cameraError={cameraError}
      canRun={foreground && (!permission.hasPermission || !device || cameraStopped)} onClose={closeDiagnostics} /> : null}
  </>;
}
const useStyles = createThemedStyles(theme => StyleSheet.create({
  page: { flex: 1, backgroundColor: theme.background }, body: { flex: 1 },
  header: { paddingHorizontal: 8, minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  toolbarGroup: { width: 96, flexDirection: 'row', alignItems: 'center' }, toolbarEnd: { justifyContent: 'flex-end' },
  toolbarAction: { width: 48, height: 48, borderRadius: theme.controlRadius, alignItems: 'center', justifyContent: 'center' },
  toolbarSelected: { backgroundColor: theme.accentSoft },
  viewfinderArea: { width: '100%', backgroundColor: theme.photoMatte },
  previewContent: { width: '100%' },
  frameLabel: { position: 'absolute', left: 12, right: 12, top: 12, flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  badge: { color: theme.onPhoto, backgroundColor: theme.photoOverlay, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8,
    fontFamily: theme.mono, fontSize: 12, fontVariant: ['tabular-nums'] },
  filterNotice: { position: 'absolute', left: 12, right: 12, bottom: 68, alignItems: 'center' },
  frameTools: { position: 'absolute', left: 8, right: 8, bottom: 8, flexDirection: 'row', justifyContent: 'space-between' },
  frameToolGroup: { flexDirection: 'row' },
  squareMask: { position: 'absolute', left: 0, right: 0, backgroundColor: theme.photoMatte },
  squareRegion: { position: 'absolute', left: 0, right: 0 },
  ghost: { width: '100%', height: '100%', opacity: 0.5 },
  stripThumbs: { position: 'absolute', left: 12, bottom: 12, flexDirection: 'row', gap: 6 },
  stripThumb: { width: 52, height: 52, borderRadius: 3, borderWidth: 2, borderColor: '#FFFFFF' },
  halfThumb: { position: 'absolute', left: 12, bottom: 12, width: '22%', aspectRatio: 3 / 4, borderRadius: 4,
    borderWidth: 2, borderColor: '#FFFFFF' },
  frameTool: { minWidth: 48, height: 48, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
  frameToolText: { color: theme.onPhoto, backgroundColor: theme.photoOverlay, paddingHorizontal: 8, paddingVertical: 6, borderRadius: 14,
    overflow: 'hidden', fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  filterNoticeText: { color: theme.onPhoto, fontSize: 12, lineHeight: 18, textAlign: 'center',
    backgroundColor: theme.photoOverlay, paddingHorizontal: 12, paddingVertical: 8, borderRadius: theme.controlRadius },
  filterError: { minHeight: 48, justifyContent: 'center' },
  viewfinder: { width: '100%', backgroundColor: theme.photoMatte, overflow: 'hidden' },
  emptyFrame: { width: '100%', padding: 24, gap: 16, justifyContent: 'center', backgroundColor: theme.inset },
  welcome: { color: theme.text, fontSize: 23, lineHeight: 32, fontWeight: '500' },
  text: { color: theme.secondary, fontSize: 15, lineHeight: 24 },
  info: { color: theme.secondary, fontSize: 13, lineHeight: 20 },
  deck: { paddingHorizontal: 16, paddingBottom: 0, gap: 8 },
  notice: { paddingVertical: 12, minHeight: 48, gap: 12 },
  error: { color: theme.error, fontSize: 14, lineHeight: 22 },
  captureRow: { paddingHorizontal: 32, paddingTop: 8, paddingBottom: 4, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  sideControl: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center', borderRadius: 28,
    backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.line },
  activeDot: { position: 'absolute', bottom: 5, width: 3, height: 3, borderRadius: 2 },
  selected: { borderColor: theme.accent, backgroundColor: theme.accentSoft },
  captureStatus: { color: theme.secondary, fontSize: 12, textAlign: 'center', paddingHorizontal: 16, lineHeight: 16, paddingBottom: 0 },
  pressed: { opacity: 0.7 }, disabled: { opacity: 0.4 },
}));
