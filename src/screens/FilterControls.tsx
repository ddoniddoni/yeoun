import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { EFFECT_LABELS } from '../domain/filters/effectSummary';
import { CAMERA_COLLECTIONS, CAMERA_FILTERS, SELECTABLE_FILTERS, isRetiredFilter, type CameraFilterId, type CameraSettings } from '../domain/filters/cameraSettings';
import { TONE_ADJUSTMENTS, localStampDate, type RetroAmount, type ToneAdjustment, type ToneControls } from '../domain/filters/retroControls';
import { CameraIcon, type CameraIconName } from './CameraIcon';
import { IconButton } from './CameraControls';
import { FilterThumbnail } from './FilterThumbnail';
import { FavoriteButton, FavoritesMessage, useFilterFavorites } from './FilterFavorites';
import { isFavoriteFilterId, type FavoriteFilterId } from '../domain/filters/favorites';
import { isRetainedLook } from '../domain/filters/retainedLooks';
import { useCameraTheme, createThemedStyles } from './ThemeProvider';
import { RecipeControls } from './RecipeControls';
import { EffectAmount } from './EffectAmount';
import { HslEditor, Segments, SplitToneEditor } from './ColorGradeControls';
import { STAMP_COLORS, STAMP_FORMATS, stampText, type StampStyle } from '../domain/filters/stampStyle';
import { TonePad } from './TonePad';
import type { ColorGradeControls } from '../domain/filters/colorGrade';

const FILTER_GROUPS = [
  { name: '전체', filters: SELECTABLE_FILTERS },
  ...CAMERA_COLLECTIONS.filter(collection => collection.name !== '원본').map(collection => ({
    name: collection.name, filters: CAMERA_FILTERS.filter(filter => collection.ids.includes(filter.id)),
  })),
];
const FILTER_BY_ID = new Map(CAMERA_FILTERS.map(filter => [filter.id, filter]));
/** A retired look in use is listed last, so the current selection is never missing from the list. */
function withCurrent(id: CameraFilterId): ReadonlyArray<typeof CAMERA_FILTERS[number]> {
  return isRetiredFilter(id) ? [...SELECTABLE_FILTERS, FILTER_BY_ID.get(id)!] : SELECTABLE_FILTERS;
}
/** The format choices show today's date the way it would be printed. */
const TODAY_STAMP = localStampDate();
const RETIRED_NOTE = '목록에서 뺀 이전 필터예요 · 즐겨찾기와 내 색감에서는 계속 쓸 수 있어요';
function useFavoriteList(ids: readonly FavoriteFilterId[]) {
  // Keep the original available in every favorites view; never auto-select a different look.
  return useMemo(() => [CAMERA_FILTERS[0], ...ids.map(id => FILTER_BY_ID.get(id)!)], [ids]);
}

function FilterStrip({ selectedId, selectedVersion, disabled, onSelect, filters = SELECTABLE_FILTERS, favoriteIds, message }: {
  selectedId: CameraFilterId; selectedVersion: string; disabled: boolean; onSelect(id: CameraFilterId): void;
  filters?: ReadonlyArray<typeof CAMERA_FILTERS[number]>;
  favoriteIds: readonly FavoriteFilterId[]; message?: ReactNode;
}) {
  const theme = useCameraTheme();
  const styles = useStyles();
  const scroll = useRef<ScrollView>(null);
  const viewport = useRef(0);
  const revealSelected = useCallback(() => {
    const index = filters.findIndex(filter => filter.id === selectedId);
    scroll.current?.scrollTo({ x: index < 0 ? 0 : Math.max(0, index * 104 - (viewport.current - 96) / 2), animated: false });
  }, [filters, selectedId]);
  useEffect(revealSelected, [revealSelected]);
  return <ScrollView ref={scroll} horizontal showsHorizontalScrollIndicator={false} style={styles.stripViewport}
    contentContainerStyle={styles.strip} accessibilityRole="radiogroup" accessibilityLabel="필터 선택"
    onLayout={event => { viewport.current = event.nativeEvent.layout.width; revealSelected(); }}
    onContentSizeChange={revealSelected}>
    {filters.map(filter => {
      const selected = selectedId === filter.id && !isRetainedLook(selectedId, selectedVersion);
      const favorite = isFavoriteFilterId(filter.id) && favoriteIds.includes(filter.id);
      return <Pressable key={filter.id} accessibilityRole="radio" accessibilityLabel={`${filter.name}${favorite ? ', 즐겨찾기' : ''}, ${filter.caption}`}
        accessibilityState={{ checked: selected, disabled }} disabled={disabled}
        onPress={() => { if (!selected) onSelect(filter.id); }}
        style={({ pressed }) => [styles.card, pressed && styles.pressed, disabled && styles.disabled]}>
        <View style={[styles.cardFrame, selected && styles.cardSelected]}>
          <FilterThumbnail id={filter.id} />
          {favorite ? <View style={styles.favoriteMark}><CameraIcon name="star" size={10} color={theme.paperAccent} /></View> : null}
          {selected ? <View style={styles.check}>
            <CameraIcon name="check" size={10} color={theme.onPaperAccent} />
          </View> : null}
        </View>
        <Text numberOfLines={1} maxFontSizeMultiplier={1.4} style={[styles.cardName, selected && styles.cardNameSelected]}>{filter.name}</Text>
      </Pressable>;
    })}
    {message ? <View style={styles.listMessage}>{message}</View> : null}
  </ScrollView>;
}

/** Always-visible quick strip in the row the filter name used to occupy; it never changes the viewfinder's size. */
export function FilterControls({ settings, disabled, onSelect, onBrowse, onOpen }: {
  settings: CameraSettings; disabled: boolean; onSelect(id: CameraFilterId): void; onBrowse(): void; onOpen(): void;
}) {
  const theme = useCameraTheme();
  const styles = useStyles();
  const scroll = useRef<ScrollView>(null);
  const offsets = useRef(new Map<CameraFilterId, number>());
  const selectedId = settings.filterId;
  const quickFilters = useMemo(() => withCurrent(selectedId), [selectedId]);
  // Keep one neighbour visible on the left so the strip reads as scrollable both ways.
  const reveal = useCallback(() => {
    const x = offsets.current.get(selectedId);
    if (x !== undefined) scroll.current?.scrollTo({ x: Math.max(0, x - 56), animated: true });
  }, [selectedId]);
  useEffect(reveal, [reveal]);
  return <View style={styles.controls}>
    <View style={styles.selection}>
      <ScrollView ref={scroll} horizontal showsHorizontalScrollIndicator={false} style={styles.quick}
        contentContainerStyle={styles.quickContent} accessibilityRole="radiogroup" accessibilityLabel="필터 빠른 선택">
        {quickFilters.map(filter => {
          const selected = filter.id === selectedId;
          return <Pressable key={filter.id} accessibilityRole="radio"
            accessibilityLabel={selected ? `${filter.name}, 필터 목록 열기` : `${filter.name}, ${filter.caption}`}
            accessibilityHint={selected ? '예시 사진으로 색감을 비교하고 촬영 화면에 적용해요.' : undefined}
            accessibilityState={{ checked: selected, disabled }} disabled={disabled}
            onLayout={event => { offsets.current.set(filter.id, event.nativeEvent.layout.x); if (selected) reveal(); }}
            onPress={() => { if (selected) onBrowse(); else onSelect(filter.id); }}
            style={({ pressed }) => [styles.quickItem, selected && styles.quickItemSelected, pressed && styles.pressed, disabled && styles.disabled]}>
            <View style={[styles.quickThumb, selected && styles.quickThumbSelected]}><FilterThumbnail id={filter.id} /></View>
            {selected ? <>
              <Text numberOfLines={1} maxFontSizeMultiplier={1.4} style={styles.name}>{filter.name}</Text>
              {filter.id !== 'original' ? <Text style={styles.value}>{Math.round(settings.intensity * 100)}<Text style={styles.unit}>%</Text></Text> : null}
              <CameraIcon name="up" size={16} color={theme.secondary} />
            </> : null}
          </Pressable>;
        })}
      </ScrollView>
      <View style={styles.selectionActions}>
        <FavoriteButton id={settings.filterId} disabled={disabled} />
        <IconButton icon="sliders" label="필터 강도와 질감 조절" onPress={onOpen} disabled={disabled} />
      </View>
    </View>
  </View>;
}

/** Static examples and a live, undimmed viewfinder; selecting never resizes the camera. */
export function FilterPickerPanel({ settings, disabled, onSelect, compact = false }: {
  settings: CameraSettings; disabled: boolean; onSelect(id: CameraFilterId): void; compact?: boolean;
}) {
  const theme = useCameraTheme();
  const styles = useStyles();
  const [groupName, setGroupName] = useState('전체');
  const favorites = useFilterFavorites();
  const favoriteFilters = useFavoriteList(favorites.ids);
  const groups = useMemo(() => [{ name: '전체', filters: withCurrent(settings.filterId) },
    { name: '즐겨찾기', filters: favoriteFilters }, ...FILTER_GROUPS.slice(1)], [favoriteFilters, settings.filterId]);
  const retainedNote = isRetainedLook(settings.filterId, settings.lookVersion)
    ? '저장해 둔 색감이에요 · 필터를 다시 고르면 새 색감이 적용돼요' : isRetiredFilter(settings.filterId) ? RETIRED_NOTE : undefined;
  const group = groups.find(item => item.name === groupName)!;
  const selected = CAMERA_FILTERS.find(filter => filter.id === settings.filterId);
  return <View style={styles.browser}>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.groups}
      accessibilityRole="tablist" accessibilityLabel="촬영 장면별 필터">
      {groups.map(item => <Pressable key={item.name} accessibilityRole="tab"
        accessibilityLabel={`${item.name}, ${item.name === '즐겨찾기' ? favorites.ids.length : item.filters.length}개`}
        accessibilityState={{ selected: groupName === item.name, disabled }} disabled={disabled}
        onPress={() => setGroupName(item.name)}
        style={({ pressed }) => [styles.group, groupName === item.name && styles.groupSelected, pressed && styles.pressed, disabled && styles.disabled]}>
        {item.name === '즐겨찾기' ? <CameraIcon name="star" size={16} color={theme.accent} /> : null}
        <Text style={[styles.groupName, groupName === item.name && styles.groupNameSelected]}>{item.name}</Text>
      </Pressable>)}
    </ScrollView>
    <Text style={styles.exampleLabel}>예시 사진 · 필터의 기본 강도</Text>
    <FilterStrip filters={group.filters} favoriteIds={favorites.ids} selectedId={settings.filterId} selectedVersion={settings.lookVersion} disabled={disabled} onSelect={onSelect}
      message={groupName === '즐겨찾기' && (favorites.ids.length === 0 || favorites.phase === 'error')
        ? <FavoritesMessage disabled={disabled} /> : undefined} />
    {!compact ? <View style={styles.captionRow}>
      <View style={styles.captionText}>
        <Text style={styles.selectedName}>{selected?.name}</Text>
        <Text style={styles.caption}>{retainedNote ?? selected?.caption}</Text>
      </View>
      <FavoriteButton id={settings.filterId} disabled={disabled} />
    </View> : retainedNote ? <Text style={styles.caption}>{retainedNote}</Text> : null}
  </View>;
}

type AmountKey = 'intensity' | 'grain' | 'bloom' | RetroAmount | ToneAdjustment;
/** The tone pad and colour grading open their own editors instead of a single amount. */
type GradeTab = 'pad' | 'hsl' | 'split';
type EffectKey = AmountKey | GradeTab;
const isTone = (key: EffectKey): key is ToneAdjustment => (TONE_ADJUSTMENTS as readonly string[]).includes(key);
const GRADE_LABELS: Readonly<Record<GradeTab, string>> = { pad: '톤 패드', hsl: 'HSL', split: '스플릿 톤' };
const isEditorTab = (key: EffectKey): key is GradeTab => key in GRADE_LABELS;
const EFFECT_ICONS: readonly (readonly [EffectKey, CameraIconName])[] = [
  ['intensity', 'sliders'], ['pad', 'pad'], ['brightness', 'sun'], ['contrast', 'vignette'], ['saturation', 'scene'], ['warmth', 'clock'],
  ['hsl', 'hsl'], ['split', 'splitTone'],
  ['grain', 'grain'], ['bloom', 'bloom'], ['softness', 'softness'], ['vignette', 'vignette'],
  ['halation', 'sun'], ['sharpness', 'focus'], ['digitalNoise', 'grid'], ['lightLeak', 'flash'], ['dust', 'grain'],
  ['aberration', 'compare'], ['fisheye', 'fisheye'], ['edgeBlur', 'edgeBlur'], ['prism', 'prism'], ['directFlash', 'directFlash'], ['frame', 'album'], ['instant', 'instant'], ['slide', 'slide'], ['filmEdge', 'filmEdge'],
];
const EFFECTS = EFFECT_ICONS.map(([key, icon]) => ({ key, icon, label: isEditorTab(key) ? GRADE_LABELS[key] : EFFECT_LABELS[key] }));

export function FilterAdjustmentPanel({ settings, disabled, onSelect, onRecipe, onIntensity, onTexture, onAdjust, onDateStamp, onReset, imported = false }: {
  settings: CameraSettings; disabled: boolean; imported?: boolean;
  onSelect(id: CameraFilterId): void; onIntensity(value: number): void;
  onRecipe(settings: CameraSettings): void;
  onTexture(control: 'grain' | 'bloom' | RetroAmount | ToneAdjustment, value: number): void;
  /** Several fields that change together: the pad's brightness and warmth, or a split-tone colour and its first strength. */
  onAdjust(patch: Partial<ColorGradeControls & ToneControls & StampStyle>): void;
  onDateStamp(enabled: boolean): void; onReset(): void;
}) {
  const theme = useCameraTheme();
  const styles = useStyles();
  const [effect, setEffect] = useState<EffectKey>('intensity');
  const original = settings.filterId === 'original';
  const { color: accent, wash } = theme.filters[settings.filterId];
  const activeEffect = EFFECTS.find(item => item.key === effect)!;
  return <View style={styles.adjustment}>
    <FilterPickerPanel settings={settings} disabled={disabled} onSelect={onSelect} />
    {!original ? <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.effects}
        accessibilityRole="tablist" accessibilityLabel="조절할 효과">
        {EFFECTS.map(item => <Pressable key={item.key} accessibilityRole="tab" accessibilityLabel={item.label}
          accessibilityState={{ selected: effect === item.key, disabled }} disabled={disabled} onPress={() => setEffect(item.key)}
          style={({ pressed }) => [styles.effect, effect === item.key && { backgroundColor: wash, borderColor: accent }, pressed && styles.pressed, disabled && styles.disabled]}>
          <CameraIcon name={item.icon} color={effect === item.key ? accent : theme.secondary} />
          <Text numberOfLines={1} maxFontSizeMultiplier={1.4} style={[styles.effectName, effect === item.key && { color: accent }]}>{item.label}</Text>
        </Pressable>)}
      </ScrollView>
      {effect === 'pad' ? <TonePad tone={{ brightness: settings.brightness, warmth: settings.warmth }} disabled={disabled} accent={accent} onTone={onAdjust} />
        : effect === 'hsl' ? <HslEditor settings={settings} disabled={disabled} accent={accent} wash={wash} onGrade={onAdjust} />
        : effect === 'split' ? <SplitToneEditor settings={settings} disabled={disabled} accent={accent} wash={wash} onGrade={onAdjust} />
          : <EffectAmount label={activeEffect.label} value={settings[effect]} signed={isTone(effect)} disabled={disabled} accent={accent}
            onChange={value => effect === 'intensity' ? onIntensity(value) : onTexture(effect, value)} />}
      <View style={styles.footer}>
        <CameraIcon name="calendar" size={20} color={settings.dateStamp ? accent : theme.secondary} />
        <Text style={styles.dateLabel}>날짜 도장</Text>
        <Switch accessibilityLabel={imported ? '가져온 날짜 도장' : '촬영 날짜 도장'} disabled={disabled} value={settings.dateStamp}
          onValueChange={onDateStamp} thumbColor={theme.onPhoto}
          ios_backgroundColor={theme.line} trackColor={{ false: theme.line, true: accent }} />
        <View style={styles.divider} />
        <IconButton icon="reset" label="현재 필터 기본값으로 초기화" disabled={disabled} onPress={onReset} />
      </View>
      {settings.intensity === 0 ? <Text style={styles.caption}>강도 0% · 날짜를 포함한 모든 효과가 꺼져 있어요</Text>
        : settings.dateStamp ? <Text style={styles.caption}>{imported ? '사진을 가져온 날짜가 찍혀요. 원래 촬영일과 다를 수 있어요.' : '촬영한 날짜가 저장 사진에도 남아요.'}</Text> : null}
      {settings.dateStamp ? <View style={styles.stampStyle}>
        <Segments label="날짜 형식" value={String(settings.stampFormat)} disabled={disabled} accent={accent} wash={wash}
          options={STAMP_FORMATS.map((_, index) => [String(index), stampText(TODAY_STAMP, index)] as const)}
          onChange={value => onAdjust({ stampFormat: Number(value) })} />
        <Segments label="날짜 색" value={String(settings.stampColor)} disabled={disabled} accent={accent} wash={wash}
          options={STAMP_COLORS.map((color, index) => [String(index), color.name] as const)}
          onChange={value => onAdjust({ stampColor: Number(value) })} />
      </View> : null}
    </> : <Text style={styles.caption}>필터를 고르면 강도와 질감을 조절할 수 있어요</Text>}
    <RecipeControls settings={settings} disabled={disabled} imported={imported} onSelect={onRecipe} />
  </View>;
}

const useStyles = createThemedStyles(theme => StyleSheet.create({
  controls: { paddingBottom: 4 },
  selection: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, height: 48 },
  quick: { flex: 1, height: 48 }, quickContent: { alignItems: 'center', gap: 4, paddingRight: 8 },
  quickItem: { height: 48, minWidth: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: theme.controlRadius },
  quickItemSelected: { paddingLeft: 4, paddingRight: 8, maxWidth: 220 },
  quickThumb: { width: 40, height: 40, borderRadius: 10, borderWidth: 2, borderColor: 'transparent', overflow: 'hidden' },
  quickThumbSelected: { borderColor: theme.accent },
  selectionActions: { flexDirection: 'row' },
  stripViewport: { height: 144, flexGrow: 0, flexShrink: 0 },
  listMessage: { justifyContent: 'center', width: 220, paddingHorizontal: 4 },
  name: { color: theme.text, fontSize: 15, fontWeight: '600', flexShrink: 1 },
  value: { color: theme.secondary, fontFamily: theme.mono, fontSize: 12, fontVariant: ['tabular-nums'] }, unit: { fontSize: 12 },
  strip: { gap: 8, paddingVertical: 4 }, card: { width: 96, gap: 8 },
  cardFrame: { height: 96, borderRadius: 8, borderWidth: 2, borderColor: 'transparent', backgroundColor: theme.inset, padding: 2 },
  cardSelected: { borderColor: theme.accent },
  cardName: { color: theme.secondary, textAlign: 'center', fontSize: 13, lineHeight: 18, fontWeight: '500' },
  cardNameSelected: { color: theme.accent, fontWeight: '600' },
  check: { width: 16, height: 16, borderRadius: 8, position: 'absolute', right: 2, bottom: 2,
    backgroundColor: theme.paperAccent, alignItems: 'center', justifyContent: 'center' },
  favoriteMark: { position: 'absolute', top: 2, right: 2, width: 16, height: 16, borderRadius: 8,
    backgroundColor: theme.paper, alignItems: 'center', justifyContent: 'center' },
  browser: { gap: 8 }, exampleLabel: { color: theme.secondary, fontSize: 12, lineHeight: 18, paddingTop: 4 },
  selectedName: { color: theme.text, fontSize: 15, lineHeight: 24, fontWeight: '600' },
  adjustment: { gap: 16 }, caption: { color: theme.secondary, fontSize: 12, lineHeight: 18 },
  captionRow: { flexDirection: 'row', alignItems: 'center', gap: 8 }, captionText: { flex: 1 },
  groups: { gap: 16 }, group: { minWidth: 48, minHeight: 48, paddingHorizontal: 4, justifyContent: 'center',
    flexDirection: 'row', alignItems: 'center', gap: 4, borderBottomWidth: 2, borderColor: 'transparent' },
  groupSelected: { borderColor: theme.accent }, groupName: { color: theme.secondary, fontSize: 13, fontWeight: '500' },
  groupNameSelected: { color: theme.accent },
  effects: { gap: 8 }, effect: { width: 72, minHeight: 72, borderRadius: theme.controlRadius, justifyContent: 'center', alignItems: 'center', gap: 8,
    borderWidth: 1, borderColor: 'transparent' },
  effectName: { color: theme.secondary, fontSize: 12 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 },
  stampStyle: { gap: 8 },
  dateLabel: { color: theme.text, fontSize: 14, flex: 1 }, divider: { width: 1, height: 20, backgroundColor: theme.line },
  pressed: { opacity: 0.65 }, disabled: { opacity: 0.4 },
}));
