import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text } from 'react-native';
import { CAMERA_FILTERS, type CameraFilterId } from '../domain/filters/cameraSettings';
import { useCameraTheme } from './ThemeProvider';
import { useReduceMotion } from './useReduceMotion';

/** Names the look for a moment after it changes. Screen readers get the change from the caller instead. */
export function FilterToast({ id }: { id: CameraFilterId }) {
  const theme = useCameraTheme();
  // Read through a ref: a late answer about the motion setting must not replay the toast.
  const reduce = useRef(false);
  reduce.current = useReduceMotion();
  const opacity = useRef(new Animated.Value(0)).current;
  const mounted = useRef(false);
  useEffect(() => {
    // The look restored at launch is not a change the user just made.
    if (!mounted.current) { mounted.current = true; return; }
    const animation = Animated.sequence([
      Animated.timing(opacity, { toValue: 1, duration: reduce.current ? 0 : 120, useNativeDriver: true }),
      Animated.delay(800),
      Animated.timing(opacity, { toValue: 0, duration: reduce.current ? 0 : 260, useNativeDriver: true }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [id, opacity]);
  const filter = CAMERA_FILTERS.find(item => item.id === id);
  return <Animated.View pointerEvents="none" accessible={false} accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants" style={[styles.toast, { opacity }]}>
    <Text style={[styles.toastName, { color: theme.onPhoto, backgroundColor: theme.photoOverlay }]}>{filter?.name}</Text>
    <Text style={[styles.toastCaption, { color: theme.onPhoto, backgroundColor: theme.photoOverlay }]}>{filter?.caption}</Text>
  </Animated.View>;
}

/** A short white blink when capture starts. It says the shutter fired, not that a photo was saved. */
export function CaptureFlash({ active }: { active: boolean }) {
  const reduce = useRef(false);
  reduce.current = useReduceMotion();
  const opacity = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!active || reduce.current) return;
    opacity.setValue(0.6);
    const animation = Animated.timing(opacity, { toValue: 0, duration: 240, useNativeDriver: true });
    animation.start();
    return () => { animation.stop(); opacity.setValue(0); };
  }, [active, opacity]);
  return <Animated.View pointerEvents="none" accessible={false} accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, styles.flash, { opacity }]} />;
}

/** Seconds left on the self-timer. The caller announces the start; each tick is also a haptic. */
export function Countdown({ seconds }: { seconds: number | undefined }) {
  const theme = useCameraTheme();
  if (seconds === undefined) return null;
  return <Animated.View pointerEvents="none" accessible={false} accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, styles.countdown]}>
    <Text style={[styles.countdownText, { color: theme.onPhoto }]}>{seconds}</Text>
  </Animated.View>;
}

const styles = StyleSheet.create({
  toast: { position: 'absolute', left: 16, right: 16, top: '42%', alignItems: 'center', gap: 4 },
  toastName: { fontSize: 20, lineHeight: 28, fontWeight: '600', paddingHorizontal: 16, paddingVertical: 4, borderRadius: 12, overflow: 'hidden' },
  toastCaption: { fontSize: 12, lineHeight: 18, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12, overflow: 'hidden', textAlign: 'center' },
  flash: { backgroundColor: '#FFFFFF' },
  countdown: { alignItems: 'center', justifyContent: 'center' },
  countdownText: { fontSize: 96, lineHeight: 112, fontWeight: '200', fontVariant: ['tabular-nums'],
    textShadowColor: 'rgba(0,0,0,0.55)', textShadowRadius: 12, textShadowOffset: { width: 0, height: 1 } },
});
