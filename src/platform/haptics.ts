export type HapticKind = 'select' | 'focus' | 'shutter' | 'success';

// Loaded on first use. A development app built before this module was added has no native
// side; feedback is then skipped, and capture, focus and filter changes carry on unaffected.
let loading: Promise<typeof import('expo-haptics') | undefined> | undefined;

/** Fire-and-forget touch feedback. It never throws and nothing waits on it. */
export function haptic(kind: HapticKind): void {
  loading ??= import('expo-haptics').catch(() => undefined);
  void loading.then(haptics => {
    if (!haptics) return undefined;
    if (kind === 'select') return haptics.selectionAsync();
    if (kind === 'success') return haptics.notificationAsync(haptics.NotificationFeedbackType.Success);
    return haptics.impactAsync(kind === 'shutter' ? haptics.ImpactFeedbackStyle.Medium : haptics.ImpactFeedbackStyle.Light);
  }).catch(() => undefined);
}
