import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { useCameraTheme } from './ThemeProvider';
import { useReduceMotion } from './useReduceMotion';

/**
 * The wordmark, one definition for every screen: "yeoun" set tight, a coral point, and a peach
 * afterimage sitting slightly off it. The offset afterimage is the same idea as the app icon.
 * With `arrive`, the afterimage drifts out from behind the point once, when the mark first shows.
 */
export function BrandMark({ size = 25, arrive = false }: { size?: number; arrive?: boolean }) {
  const theme = useCameraTheme();
  const reduce = useRef(false);
  reduce.current = useReduceMotion();
  const drift = useRef(new Animated.Value(arrive ? 0 : 1)).current;
  useEffect(() => {
    if (!arrive) return undefined;
    if (reduce.current) { drift.setValue(1); return undefined; }
    const animation = Animated.timing(drift, { toValue: 1, duration: 700, delay: 150, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [arrive, drift]);
  const dot = Math.max(4, Math.round(size * 0.2));
  const shift = dot * 0.55;
  return <View accessible accessibilityRole="header" accessibilityLabel="여운" style={styles.mark}>
    <Text allowFontScaling={false} style={[styles.word, { color: theme.text, fontSize: size, lineHeight: Math.round(size * 1.24),
      letterSpacing: -size * 0.052 }]}>yeoun</Text>
    <View style={{ width: dot + shift, height: dot + shift, marginLeft: Math.round(size * 0.08), marginBottom: Math.round(size * 0.2) }}>
      <Animated.View style={[styles.point, { width: dot, height: dot, borderRadius: dot / 2, backgroundColor: theme.afterglow,
        opacity: drift.interpolate({ inputRange: [0, 1], outputRange: [0, 0.9] }),
        transform: [{ translateX: drift.interpolate({ inputRange: [0, 1], outputRange: [0, shift] }) },
          { translateY: drift.interpolate({ inputRange: [0, 1], outputRange: [0, -shift] }) }] }]} />
      <View style={[styles.point, { width: dot, height: dot, borderRadius: dot / 2, backgroundColor: theme.shutter }]} />
    </View>
  </View>;
}

const styles = StyleSheet.create({
  mark: { flexDirection: 'row', alignItems: 'flex-end', flexShrink: 1 },
  word: { fontWeight: '700' },
  point: { position: 'absolute', left: 0, bottom: 0 },
});
