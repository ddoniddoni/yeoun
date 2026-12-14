import { StyleSheet, Text, View } from 'react-native';
import { IconButton } from './CameraControls';
import { createThemedStyles } from './ThemeProvider';

/** A stepped amount: 0..100, or -100..100 around a centre of 0 when signed. */
export function EffectAmount({ label, value, signed = false, disabled, accent, onChange }: {
  label: string; value: number; disabled: boolean; accent: string; onChange(value: number): void;
  /** -100..100 around a centre of 0 instead of 0..100. */
  signed?: boolean;
}) {
  const styles = useStyles();
  const percent = Math.round(value * 100);
  const min = signed ? -100 : 0;
  const change = (delta: number) => {
    if (!disabled) onChange(Math.max(min, Math.min(100, percent + delta)) / 100);
  };
  const shown = signed && percent > 0 ? `+${percent}` : `${percent}`;
  // A signed value fills from the centre towards its side.
  const fill = signed ? { left: `${Math.min(50, 50 + percent / 2)}%` as const, width: `${Math.abs(percent) / 2}%` as const }
    : { left: '0%' as const, width: `${percent}%` as const };
  return <View style={styles.amount}>
    <View style={styles.amountHeading}><Text style={styles.amountLabel}>{label}</Text>
      <Text style={[styles.amountValue, { color: accent }]}>{shown}{signed ? null : <Text style={styles.unit}> %</Text>}</Text></View>
    <View style={styles.amountRow}>
      <IconButton icon="minus" label={`${label} 10 낮추기`} disabled={disabled || percent === min} onPress={() => change(-10)} />
      <View accessible accessibilityRole="adjustable" accessibilityLabel={label}
        accessibilityValue={{ min, max: 100, now: percent, text: signed ? shown : `${percent}%` }} accessibilityState={{ disabled }}
        accessibilityActions={[{ name: 'increment', label: '10 높이기' }, { name: 'decrement', label: '10 낮추기' }]}
        onAccessibilityAction={event => {
          if (event.nativeEvent.actionName === 'increment') change(10);
          if (event.nativeEvent.actionName === 'decrement') change(-10);
        }} style={styles.meter}>
        <View style={styles.track}><View style={[styles.fill, fill, { backgroundColor: accent }]} /></View>
        <View style={styles.ticks}>{[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(tick => <View key={tick}
          style={[styles.tick, tick % 5 === 0 && styles.majorTick]} />)}</View>
      </View>
      <IconButton icon="plus" label={`${label} 10 높이기`} disabled={disabled || percent === 100} onPress={() => change(10)} />
    </View>
  </View>;
}

const useStyles = createThemedStyles(theme => StyleSheet.create({
  amount: { borderRadius: theme.panelRadius, padding: 12, backgroundColor: theme.inset, gap: 4 },
  amountHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, minHeight: 32 },
  amountLabel: { color: theme.text, fontSize: 14, fontWeight: '500' }, amountValue: { fontFamily: theme.mono, fontSize: 22, fontVariant: ['tabular-nums'] },
  unit: { fontSize: 12 },
  amountRow: { flexDirection: 'row', alignItems: 'center', gap: 4 }, meter: { flex: 1, minHeight: 48, justifyContent: 'center', gap: 8 },
  track: { height: 4, backgroundColor: theme.line, borderRadius: 2 }, fill: { position: 'absolute', height: 4, borderRadius: 2 },
  ticks: { flexDirection: 'row', justifyContent: 'space-between' }, tick: { width: 1, height: 3, backgroundColor: theme.line },
  majorTick: { height: 6, backgroundColor: theme.secondary },
}));
