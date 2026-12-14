import { useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { describePad, nudgePad, padPosition, padTone, type PadTone } from '../domain/filters/tonePad';
import { haptic } from '../platform/haptics';
import { useScrollLock } from './CameraSheet';
import { createThemedStyles, useCameraTheme } from './ThemeProvider';

const STRIPS = 16;
const KNOB = 28;
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const strip = (index: number) => (index + 0.5) / STRIPS * 2 - 1; // -1..1 across the pad
// Soft washes, not a colour picker: they hint at the direction each axis moves the photo.
const WARMTH = Array.from({ length: STRIPS }, (_, index) => {
  const t = strip(index);
  return t < 0 ? `rgba(70, 128, 214, ${(-t * 0.5).toFixed(3)})` : `rgba(232, 150, 58, ${(t * 0.5).toFixed(3)})`;
});
const LIGHT = Array.from({ length: STRIPS }, (_, index) => {
  const t = -strip(index); // top is brighter
  return t > 0 ? `rgba(255, 255, 255, ${(t * 0.45).toFixed(3)})` : `rgba(0, 0, 0, ${(-t * 0.45).toFixed(3)})`;
});

/** Brightness (vertical) and warmth (horizontal) on one surface, in the spirit of a photo-styles pad. */
export function TonePad({ tone, disabled, accent, onTone }: {
  tone: PadTone; disabled: boolean; accent: string; onTone(tone: PadTone): void;
}) {
  const theme = useCameraTheme();
  const styles = useStyles();
  const lock = useScrollLock();
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const size = useRef(box);
  const latest = useRef({ tone, onTone, disabled });
  latest.current = { tone, onTone, disabled };
  const responder = useMemo(() => {
    const start = { x: 0, y: 0 };
    let sent: PadTone = latest.current.tone;
    const move = (dx: number, dy: number) => {
      const { width, height } = size.current;
      if (width <= 0 || height <= 0) return;
      const point = { x: clamp01((start.x + dx) / width), y: clamp01((start.y + dy) / height) };
      setDrag(point);
      const next = padTone(point.x, point.y);
      if (next.brightness === sent.brightness && next.warmth === sent.warmth) return;
      // A light tick when an axis settles on its centre, so the neutral point can be found by feel.
      if ((next.brightness === 0 && sent.brightness !== 0) || (next.warmth === 0 && sent.warmth !== 0)) haptic('select');
      sent = next;
      latest.current.onTone(next);
    };
    const end = () => { setDrag(null); lock(false); };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => !latest.current.disabled,
      onMoveShouldSetPanResponder: () => !latest.current.disabled,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: event => {
        lock(true);
        sent = latest.current.tone;
        start.x = event.nativeEvent.locationX; start.y = event.nativeEvent.locationY;
        move(0, 0);
      },
      onPanResponderMove: (_, gesture) => move(gesture.dx, gesture.dy),
      onPanResponderRelease: end,
      onPanResponderTerminate: end,
    });
  }, [lock]);
  const position = drag ?? padPosition(tone);
  const centred = tone.brightness === 0 && tone.warmth === 0;
  const description = describePad(tone);
  return <View style={styles.wrap}>
    <View style={styles.heading}>
      <Text style={styles.label}>톤 패드</Text>
      <Text style={[styles.value, { color: accent }]}>{description}</Text>
    </View>
    <View {...responder.panHandlers} accessible accessibilityRole="adjustable" accessibilityLabel="톤 패드"
      accessibilityHint="위아래로 밝기, 좌우로 온도를 함께 바꿔요." accessibilityValue={{ text: description }}
      accessibilityState={{ disabled }}
      accessibilityActions={[{ name: 'increment', label: '밝게' }, { name: 'decrement', label: '어둡게' },
        { name: 'warmer', label: '따뜻하게' }, { name: 'cooler', label: '차갑게' }, { name: 'centre', label: '가운데로' }]}
      onAccessibilityAction={event => {
        if (disabled) return;
        const action = event.nativeEvent.actionName;
        if (action === 'increment') onTone(nudgePad(tone, 'brightness', 0.1));
        if (action === 'decrement') onTone(nudgePad(tone, 'brightness', -0.1));
        if (action === 'warmer') onTone(nudgePad(tone, 'warmth', 0.1));
        if (action === 'cooler') onTone(nudgePad(tone, 'warmth', -0.1));
        if (action === 'centre') onTone({ brightness: 0, warmth: 0 });
      }}
      onLayout={event => {
        const { width, height } = event.nativeEvent.layout;
        size.current = { width, height }; setBox({ width, height });
      }}
      style={[styles.pad, disabled && styles.disabled]}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <View style={styles.columns}>{WARMTH.map(color => <View key={color} style={[styles.column, { backgroundColor: color }]} />)}</View>
        <View style={[StyleSheet.absoluteFill, styles.rows]}>{LIGHT.map(color => <View key={color} style={[styles.row, { backgroundColor: color }]} />)}</View>
        <View style={[styles.axisV, { backgroundColor: theme.line }]} />
        <View style={[styles.axisH, { backgroundColor: theme.line }]} />
        <Text style={[styles.edge, styles.top]}>밝게</Text>
        <Text style={[styles.edge, styles.bottom]}>어둡게</Text>
        <Text style={[styles.edge, styles.left]}>차갑게</Text>
        <Text style={[styles.edge, styles.right]}>따뜻하게</Text>
        {box.width > 0 ? <View style={[styles.knob, { backgroundColor: accent,
          left: position.x * box.width - KNOB / 2, top: position.y * box.height - KNOB / 2 },
          drag && styles.knobActive]} /> : null}
      </View>
    </View>
    {!centred ? <Pressable accessibilityRole="button" accessibilityLabel="톤 패드 가운데로" disabled={disabled}
      onPress={() => onTone({ brightness: 0, warmth: 0 })}
      style={({ pressed }) => [styles.reset, pressed && styles.pressed, disabled && styles.disabled]}>
      <Text style={styles.resetText}>가운데로</Text>
    </Pressable> : <Text style={styles.note}>끌어서 밝기와 온도를 한 번에 바꿔요. 가운데에서 살짝 멈춰요.</Text>}
  </View>;
}

const useStyles = createThemedStyles(theme => StyleSheet.create({
  wrap: { gap: 8 },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4, minHeight: 32 },
  label: { color: theme.text, fontSize: 14, fontWeight: '500' },
  value: { fontFamily: theme.mono, fontSize: 14, fontVariant: ['tabular-nums'] },
  pad: { height: 200, borderRadius: theme.panelRadius, backgroundColor: theme.inset, overflow: 'hidden',
    borderWidth: 1, borderColor: theme.line },
  columns: { ...StyleSheet.absoluteFillObject, flexDirection: 'row' }, column: { flex: 1 },
  rows: { flexDirection: 'column' }, row: { flex: 1 },
  axisV: { position: 'absolute', left: '50%', top: 0, bottom: 0, width: 1 },
  axisH: { position: 'absolute', top: '50%', left: 0, right: 0, height: 1 },
  edge: { position: 'absolute', color: theme.text, fontSize: 11, fontWeight: '500', paddingHorizontal: 6, paddingVertical: 2,
    borderRadius: 8, backgroundColor: theme.surface, overflow: 'hidden', opacity: 0.85 },
  top: { top: 8, alignSelf: 'center' }, bottom: { bottom: 8, alignSelf: 'center' },
  left: { left: 8, top: '50%', marginTop: -10 }, right: { right: 8, top: '50%', marginTop: -10 },
  knob: { position: 'absolute', width: KNOB, height: KNOB, borderRadius: KNOB / 2, borderWidth: 3, borderColor: '#FFFFFF',
    shadowColor: '#000000', shadowOpacity: 0.3, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 3 },
  knobActive: { transform: [{ scale: 1.15 }] },
  note: { color: theme.secondary, fontSize: 12, lineHeight: 18 },
  reset: { alignSelf: 'flex-end', minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  resetText: { color: theme.secondary, fontSize: 13, textDecorationLine: 'underline' },
  pressed: { opacity: 0.65 }, disabled: { opacity: 0.4 },
}));
