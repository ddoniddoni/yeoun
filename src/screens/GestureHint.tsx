import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useCameraTheme } from './ThemeProvider';
import { useReduceMotion } from './useReduceMotion';

/**
 * First-run card on the viewfinder naming its hidden gestures. It never blocks the shutter or the
 * gestures themselves: using either one ends the hint just like closing it. Screen reader users
 * swipe to move between controls, so for them the card stays hidden and the strip is the way in.
 */
export function GestureHint({ visible, zoom, onDismiss }: { visible: boolean; zoom: boolean; onDismiss(): void }) {
  const theme = useCameraTheme();
  const reduce = useReduceMotion();
  const [screenReader, setScreenReader] = useState<boolean>();
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isScreenReaderEnabled().then(value => { if (live) setScreenReader(value); }).catch(() => setScreenReader(true));
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', setScreenReader);
    return () => { live = false; subscription.remove(); };
  }, []);
  const shown = visible && screenReader === false;
  const opacity = useRef(new Animated.Value(0)).current;
  const slide = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!shown) { opacity.setValue(0); return undefined; }
    const appear = Animated.timing(opacity, { toValue: 1, duration: reduce ? 0 : 240, useNativeDriver: true });
    appear.start();
    if (reduce) return () => appear.stop();
    // A fingertip sliding across, the same way the look changes.
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(slide, { toValue: 1, duration: 900, useNativeDriver: true }),
      Animated.delay(250),
      Animated.timing(slide, { toValue: 0, duration: 0, useNativeDriver: true }),
      Animated.delay(350),
    ]));
    loop.start();
    return () => { appear.stop(); loop.stop(); };
  }, [shown, reduce, opacity, slide]);
  if (!shown) return null;
  const ink = { color: theme.onPhoto };
  return <Animated.View pointerEvents="box-none" style={[styles.layer, { opacity }]}>
    <View style={[styles.card, { backgroundColor: theme.photoOverlay }]}>
      <View style={styles.track} accessible={false}>
        <View style={[styles.rail, { backgroundColor: theme.onPhoto }]} />
        <Animated.View style={[styles.finger, { borderColor: theme.onPhoto,
          opacity: slide.interpolate({ inputRange: [0, 0.15, 0.85, 1], outputRange: [0, 1, 1, 0] }),
          transform: [{ translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [44, -44] }) }] }]} />
      </View>
      <Text style={[styles.line, ink]}>좌우로 밀면 필터가 바뀌어요</Text>
      {zoom ? <Text style={[styles.line, ink]}>두 손가락으로 벌리면 확대돼요</Text> : null}
      <Text style={[styles.subline, ink]}>탭하면 그 자리에 초점을 맞춰요</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="안내 닫기" onPress={onDismiss} hitSlop={8}
        style={({ pressed }) => [styles.close, { borderColor: theme.onPhoto }, pressed && styles.pressed]}>
        <Text style={[styles.closeText, ink]}>알겠어요</Text>
      </Pressable>
    </View>
  </Animated.View>;
}

const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { alignItems: 'center', gap: 6, paddingHorizontal: 20, paddingTop: 16, paddingBottom: 12, borderRadius: 18, maxWidth: 320 },
  track: { width: 120, height: 28, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  rail: { position: 'absolute', left: 8, right: 8, height: 1, opacity: 0.35 },
  finger: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, backgroundColor: 'rgba(255,255,255,0.25)' },
  line: { fontSize: 15, lineHeight: 22, fontWeight: '600', textAlign: 'center' },
  subline: { fontSize: 12, lineHeight: 18, opacity: 0.8, textAlign: 'center' },
  close: { marginTop: 8, minHeight: 40, minWidth: 96, paddingHorizontal: 16, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center', justifyContent: 'center' },
  closeText: { fontSize: 13, fontWeight: '600' },
  pressed: { opacity: 0.6 },
});
