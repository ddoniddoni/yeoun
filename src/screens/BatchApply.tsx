import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BATCH_LIMIT, type BatchState } from '../domain/batch/batchApply';
import type { CameraSettings } from '../domain/filters/cameraSettings';
import { recipeSettingsForContext } from '../domain/recipes/recipe';
import { CameraAction } from './CameraControls';
import { CameraIcon } from './CameraIcon';
import { settingsLabel, useRecipeList } from './RecipeControls';
import { createThemedStyles, useCameraTheme } from './ThemeProvider';

export function batchSummary(state: BatchState): string {
  if (state.phase !== 'done') return '';
  const saved = state.saved > 0 ? `${state.saved}장을 사진 앱에 저장했어요.` : '저장한 사진이 없어요.';
  const failed = state.failed > 0 ? ` ${state.failed}장은 적용하지 못했어요.` : '';
  return `${saved}${failed}`;
}

/** Pick a look, then up to 20 album photos; each becomes a new photo in the Photos app. */
export function BatchApplyPanel({ settings, state, disabled, onStart, onStop, onAgain }: {
  settings: CameraSettings; state: BatchState; disabled: boolean;
  onStart(settings: CameraSettings): void; onStop(): void; onAgain(): void;
}) {
  const theme = useCameraTheme();
  const styles = useStyles();
  const recipes = useRecipeList();
  const [choice, setChoice] = useState<string>('current');
  const looks = [{ id: 'current', name: '지금 색감', settings: recipeSettingsForContext(settings, true) },
    ...recipes.flatMap(recipe => recipe.available ? [{ id: recipe.id, name: recipe.name, settings: recipeSettingsForContext(recipe.settings, true) }] : [])];
  const chosen = looks.find(look => look.id === choice) ?? looks[0]!;

  if (state.phase === 'picking' || state.phase === 'running') {
    const fraction = state.total > 0 ? state.processed / state.total : 0;
    return <View style={styles.panel}>
      <Text accessibilityLiveRegion="polite" style={styles.progressText}>
        {state.phase === 'picking' ? '사진을 골라 주세요' : `${Math.min(state.processed + 1, state.total)} / ${state.total}장 적용 중`}
      </Text>
      <View style={styles.track}><View style={[styles.fill, { width: `${fraction * 100}%`, backgroundColor: theme.accent }]} /></View>
      {state.phase === 'running' ? <Text style={styles.note}>
        저장 {state.saved}장{state.failed > 0 ? ` · 실패 ${state.failed}장` : ''} · 사진마다 저장이 끝난 뒤에 개수가 올라가요
      </Text> : null}
      {state.phase === 'running' ? <CameraAction icon="close" label={state.stopping ? '지금 사진까지 하고 멈추는 중…' : '멈추기'}
        disabled={!!state.stopping} onPress={onStop} /> : null}
    </View>;
  }

  if (state.phase === 'done') {
    return <View style={styles.panel}>
      <View accessible accessibilityRole="summary" style={styles.result}>
        <CameraIcon name={state.saved > 0 ? 'check' : 'close'} color={state.saved > 0 ? theme.accent : theme.secondary} />
        <Text style={styles.resultText}>{batchSummary(state)}</Text>
      </View>
      {state.message ? <Text accessibilityRole="alert" style={styles.note}>{state.message}</Text> : null}
      {state.failed > 0 ? <Text style={styles.note}>너무 크거나 열 수 없는 형식, 기기에 내려받지 않은 사진은 건너뛰어요.</Text> : null}
      <CameraAction icon="album" label="다른 사진 고르기" disabled={disabled} onPress={onAgain} />
    </View>;
  }

  return <View style={styles.panel}>
    <Text style={styles.note}>고른 사진마다 색감을 적용해 새 사진으로 저장해요. 앨범의 원본은 그대로 남아요. 한 번에 {BATCH_LIMIT}장까지, 날짜 도장은 넣지 않아요.</Text>
    <View accessibilityRole="radiogroup" accessibilityLabel="적용할 색감" style={styles.looks}>
      {looks.map(look => {
        const selected = look.id === chosen.id;
        return <Pressable key={look.id} accessibilityRole="radio" accessibilityLabel={`${look.name}, ${settingsLabel(look.settings)}`}
          accessibilityState={{ checked: selected, disabled }} disabled={disabled} onPress={() => setChoice(look.id)}
          style={({ pressed }) => [styles.look, selected && { borderColor: theme.accent }, pressed && styles.pressed, disabled && styles.disabled]}>
          <View style={[styles.radio, selected && { borderColor: theme.accent }]}>
            {selected ? <View style={[styles.radioDot, { backgroundColor: theme.accent }]} /> : null}
          </View>
          <View style={styles.lookText}>
            <Text numberOfLines={1} style={styles.lookName}>{look.name}</Text>
            <Text numberOfLines={1} style={styles.note}>{settingsLabel(look.settings)}</Text>
          </View>
        </Pressable>;
      })}
    </View>
    <CameraAction primary icon="album" label={`사진 고르기 · 최대 ${BATCH_LIMIT}장`} disabled={disabled} onPress={() => onStart(chosen.settings)} />
  </View>;
}

const useStyles = createThemedStyles(theme => StyleSheet.create({
  panel: { gap: 12 },
  note: { color: theme.secondary, fontSize: 12, lineHeight: 18 },
  looks: { gap: 8 },
  look: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 12,
    borderRadius: theme.controlRadius, borderWidth: 1, borderColor: theme.line, backgroundColor: theme.inset },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: theme.line, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  lookText: { flex: 1, gap: 2 },
  lookName: { color: theme.text, fontSize: 15, fontWeight: '500' },
  progressText: { color: theme.text, fontSize: 17, fontWeight: '600', fontFamily: theme.mono, fontVariant: ['tabular-nums'] },
  track: { height: 4, borderRadius: 2, backgroundColor: theme.line, overflow: 'hidden' },
  fill: { height: 4, borderRadius: 2 },
  result: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  resultText: { color: theme.text, fontSize: 15, lineHeight: 22, flex: 1 },
  pressed: { opacity: 0.65 }, disabled: { opacity: 0.4 },
}));
