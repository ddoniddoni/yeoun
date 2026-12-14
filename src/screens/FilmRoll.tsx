import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, Animated, Easing, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { ROLL_EXPOSURES, minutesLeft, rollStage, type FilmRoll, type RollShot } from '../domain/roll/filmRoll';
import { CAMERA_FILTERS } from '../domain/filters/cameraSettings';
import { CameraAction } from './CameraControls';
import { CameraIcon } from './CameraIcon';
import { useReduceMotion } from './useReduceMotion';
import { createThemedStyles, useCameraTheme } from './ThemeProvider';

const filterName = (id: string) => CAMERA_FILTERS.find(filter => filter.id === id)?.name ?? '';
const rollDate = (roll: FilmRoll) => {
  const date = new Date(roll.startedAt);
  return `${date.getMonth() + 1}월 ${date.getDate()}일 롤`;
};

/** One line under the filter strip: the roll in the camera, or the newest roll at the lab. */
export function FilmRollCard({ rolls, now, rollMode, disabled, onOpen, onDevelop }: {
  rolls: readonly FilmRoll[]; now: number; rollMode: boolean; disabled: boolean;
  onOpen(): void; onDevelop(roll: FilmRoll): void;
}) {
  const theme = useCameraTheme();
  const styles = useStyles();
  const loaded = rolls.find(roll => rollStage(roll, now) === 'shooting');
  const ready = rolls.filter(roll => rollStage(roll, now) === 'developed' && !roll.revealed);
  const developing = rolls.filter(roll => rollStage(roll, now) === 'developing');
  if (!rollMode && !loaded && ready.length === 0 && developing.length === 0 && rolls.length === 0) return null;
  const used = loaded?.shots.length ?? 0;
  const status = ready.length > 0 ? `현상 완료 · ${ready[0]!.shots.length}장이 나왔어요`
    : developing.length > 0 ? `현상 중 · 약 ${minutesLeft(developing[0]!, now)}분 남음`
      : rollMode ? `필름 ${used}/${ROLL_EXPOSURES} · ${ROLL_EXPOSURES - used}장 남음` : `필름 보관함 · ${rolls.length}롤`;
  return <View style={styles.card}>
    <Pressable accessibilityRole="button" accessibilityLabel={`${status}. 필름 보관함 열기`} disabled={disabled} onPress={onOpen}
      style={({ pressed }) => [styles.cardMain, pressed && styles.pressed, disabled && styles.disabled]}>
      <CameraIcon name="film" size={22} color={ready.length > 0 ? theme.accent : theme.secondary} />
      <Text numberOfLines={1} style={[styles.cardText, ready.length > 0 && { color: theme.accent }]}>{status}</Text>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
    {rollMode && loaded && used > 0 ? <Pressable accessibilityRole="button" accessibilityLabel="이 롤 현상 맡기기"
      disabled={disabled} onPress={() => onDevelop(loaded)}
      style={({ pressed }) => [styles.develop, pressed && styles.pressed, disabled && styles.disabled]}>
      <Text style={styles.developText}>현상 맡기기</Text>
    </Pressable> : null}
  </View>;
}

/** Confirm handing in a roll that still has exposures left. */
export function confirmDevelop(roll: FilmRoll, onConfirm: () => void) {
  const left = ROLL_EXPOSURES - roll.shots.length;
  if (left === 0) { onConfirm(); return; }
  Alert.alert('현상을 맡길까요?', `남은 ${left}장은 비워 둔 채 ${roll.shots.length}장을 현상해요. 현상이 끝날 때까지 사진은 볼 수 없어요.`, [
    { text: '취소', style: 'cancel' }, { text: '현상 맡기기', onPress: onConfirm },
  ]);
}

type SaveState = Readonly<Record<string, 'saving' | 'error'>>;

export function FilmRollPanel({ rolls, now, base, onReveal, onSave, onDelete }: {
  rolls: readonly FilmRoll[]; now: number; base?: string;
  onReveal(roll: FilmRoll): void;
  /** Resolves only after the gallery save and its record succeeded. */
  onSave(roll: FilmRoll, shot: RollShot): Promise<void>;
  onDelete(roll: FilmRoll): void;
}) {
  const styles = useStyles();
  if (rolls.length === 0) return <Text style={styles.caption}>필름 모드로 찍은 롤이 여기에 모여요. 현상이 끝나면 사진을 볼 수 있어요.</Text>;
  return <>
    <Text style={styles.caption}>롤 사진은 이 기기 안에만 보관돼요. 사진 앱에 저장하거나 롤을 지울 수 있어요.</Text>
    {rolls.map(roll => <RollSection key={roll.id} roll={roll} now={now} base={base}
      onReveal={onReveal} onSave={onSave} onDelete={onDelete} />)}
  </>;
}

function RollSection({ roll, now, base, onReveal, onSave, onDelete }: {
  roll: FilmRoll; now: number; base?: string; onReveal(roll: FilmRoll): void;
  onSave(roll: FilmRoll, shot: RollShot): Promise<void>; onDelete(roll: FilmRoll): void;
}) {
  const theme = useCameraTheme();
  const styles = useStyles();
  const stage = rollStage(roll, now);
  const [selected, setSelected] = useState<string>();
  const [saving, setSaving] = useState<SaveState>({});
  const shot = roll.shots.find(item => item.name === selected);
  const unsaved = roll.shots.filter(item => !item.saved);
  const save = async (item: RollShot) => {
    setSaving(value => ({ ...value, [item.name]: 'saving' }));
    try {
      await onSave(roll, item);
      setSaving(value => { const next: Record<string, 'saving' | 'error'> = { ...value }; delete next[item.name]; return next; });
    } catch { setSaving(value => ({ ...value, [item.name]: 'error' })); }
  };
  const saveAll = async () => { for (const item of unsaved) await save(item); };
  const busy = Object.values(saving).includes('saving');
  return <View style={styles.roll}>
    <View style={styles.rollHeading}>
      <View style={styles.rollTitle}>
        <Text accessibilityRole="header" style={styles.rollName}>{rollDate(roll)}</Text>
        <Text style={styles.caption}>{stage === 'shooting' ? `촬영 중 · ${roll.shots.length}/${ROLL_EXPOSURES}장`
          : stage === 'developing' ? `현상 중 · 약 ${minutesLeft(roll, now)}분 남음 · ${roll.shots.length}장`
            : `${roll.shots.length}장 · 저장 ${roll.shots.length - unsaved.length}장`}</Text>
      </View>
      {stage !== 'shooting' ? <Pressable accessibilityRole="button" accessibilityLabel={`${rollDate(roll)} 지우기`} disabled={busy}
        onPress={() => Alert.alert('이 롤을 지울까요?', unsaved.length > 0 && stage === 'developed'
          ? `사진 앱에 저장하지 않은 ${unsaved.length}장도 함께 지워져요. 되돌릴 수 없어요.` : '되돌릴 수 없어요.', [
          { text: '취소', style: 'cancel' }, { text: '지우기', style: 'destructive', onPress: () => onDelete(roll) },
        ])} style={({ pressed }) => [styles.remove, pressed && styles.pressed, busy && styles.disabled]}>
        <Text style={styles.removeText}>지우기</Text>
      </Pressable> : null}
    </View>
    {stage === 'developed' && base ? <>
      {shot ? <View style={styles.viewer}>
        <Image accessibilityLabel={`${filterName(shot.filterId)} 사진`} source={{ uri: base + shot.name }}
          style={[styles.large, { aspectRatio: shot.width / shot.height }]} resizeMode="contain" />
        <CameraAction primary={!shot.saved} icon={shot.saved ? 'check' : 'download'}
          label={shot.saved ? '사진 앱에 저장됨' : saving[shot.name] === 'saving' ? '저장 중…' : saving[shot.name] === 'error' ? '저장 실패 · 다시 저장' : '사진 앱에 저장'}
          disabled={shot.saved || saving[shot.name] === 'saving'} onPress={() => { void save(shot); }} />
      </View> : null}
      <Prints roll={roll} base={base} selected={selected} onSelect={setSelected} onReveal={onReveal} />
      {unsaved.length > 0 ? <CameraAction icon="download" label={busy ? '저장 중…' : `남은 ${unsaved.length}장 모두 저장`}
        disabled={busy} onPress={() => { void saveAll(); }} /> : <Text style={styles.caption}>모든 사진을 사진 앱에 저장했어요.</Text>}
      {Object.values(saving).includes('error') ? <Text accessibilityRole="alert" style={styles.error}>
        저장하지 못한 사진이 있어요. 권한과 공간을 확인한 뒤 다시 저장해 주세요.</Text> : null}
    </> : stage === 'developed' ? null : <View style={styles.canister}>
      <CameraIcon name="film" size={28} color={theme.secondary} />
      <Text style={styles.caption}>{stage === 'developing' ? '현상이 끝나면 여기에서 사진이 나타나요.' : '롤을 다 쓰거나 현상을 맡기면 사진을 볼 수 있어요.'}</Text>
    </View>}
  </View>;
}

/** The contact sheet. The first time a roll is opened its prints come up out of the developer. */
function Prints({ roll, base, selected, onSelect, onReveal }: {
  roll: FilmRoll; base: string; selected?: string; onSelect(name: string): void; onReveal(roll: FilmRoll): void;
}) {
  const styles = useStyles();
  const reduceMotion = useReduceMotion();
  const developing = useRef(!roll.revealed).current;
  const progress = useRef(roll.shots.map(() => new Animated.Value(developing ? 0 : 1))).current;
  const revealed = useRef(onReveal); revealed.current = onReveal;
  useEffect(() => {
    if (!developing) return undefined;
    AccessibilityInfo.announceForAccessibility(`${roll.shots.length}장이 현상됐어요.`);
    if (reduceMotion) {
      for (const value of progress) value.setValue(1);
      revealed.current(roll);
      return undefined;
    }
    const animation = Animated.stagger(140, progress.map(value => Animated.timing(value, {
      toValue: 1, duration: 2600, easing: Easing.inOut(Easing.quad), useNativeDriver: true,
    })));
    animation.start(({ finished }) => { if (finished) revealed.current(roll); });
    return () => animation.stop();
  // The reveal plays once per mount of a roll that had not been revealed yet.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduceMotion]);
  return <View style={styles.grid}>
    {roll.shots.map((item, index) => {
      const value = progress[index]!;
      return <Pressable key={item.name} accessibilityRole="imagebutton"
        accessibilityLabel={`${index + 1}번째 사진, ${filterName(item.filterId)}${item.saved ? ', 저장됨' : ''}`}
        accessibilityState={{ selected: selected === item.name }} onPress={() => onSelect(item.name)}
        style={[styles.print, selected === item.name && styles.printSelected]}>
        <Animated.Image source={{ uri: base + item.name }} resizeMode="cover"
          style={[styles.thumb, { opacity: value }]} />
        {/* Developer tint: the print starts warm and dark and clears as the image comes up. */}
        <Animated.View pointerEvents="none" style={[styles.tint, {
          opacity: value.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0.85, 0.35, 0] }),
        }]} />
        {item.saved ? <View style={styles.savedMark}><CameraIcon name="check" size={12} color="#FFFFFF" /></View> : null}
      </Pressable>;
    })}
  </View>;
}

const useStyles = createThemedStyles(theme => StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 },
  cardMain: { flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12,
    borderRadius: theme.controlRadius, backgroundColor: theme.inset },
  cardText: { flex: 1, color: theme.text, fontSize: 14, fontVariant: ['tabular-nums'] },
  chevron: { color: theme.secondary, fontSize: 18 },
  develop: { minHeight: 48, paddingHorizontal: 14, justifyContent: 'center', borderRadius: theme.controlRadius,
    borderWidth: 1, borderColor: theme.accent },
  developText: { color: theme.accent, fontSize: 14, fontWeight: '600' },
  caption: { color: theme.secondary, fontSize: 13, lineHeight: 20 },
  error: { color: theme.error, fontSize: 13, lineHeight: 20 },
  roll: { gap: 12 },
  rollHeading: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rollTitle: { flex: 1, gap: 2 },
  rollName: { color: theme.text, fontSize: 17, fontWeight: '600' },
  remove: { minHeight: 48, minWidth: 48, paddingHorizontal: 8, justifyContent: 'center' },
  removeText: { color: theme.error, fontSize: 14 },
  canister: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: theme.controlRadius,
    backgroundColor: theme.inset },
  viewer: { gap: 12 },
  large: { width: '100%', borderRadius: 8, backgroundColor: theme.photoMatte },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  print: { width: '23.5%', aspectRatio: 3 / 4, borderRadius: 4, overflow: 'hidden', backgroundColor: theme.paper,
    borderWidth: 2, borderColor: theme.paper },
  printSelected: { borderColor: theme.accent },
  thumb: { width: '100%', height: '100%' },
  tint: { ...StyleSheet.absoluteFillObject, backgroundColor: '#3A2A1E' },
  savedMark: { position: 'absolute', right: 4, bottom: 4, width: 18, height: 18, borderRadius: 9,
    alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(20,20,20,0.6)' },
  pressed: { opacity: 0.7 }, disabled: { opacity: 0.4 },
}));
