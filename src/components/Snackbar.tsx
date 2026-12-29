import { MINI_PLAYER_CLEARANCE } from '@/lib/layout';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

const SNACKBAR_DURATION_MS = 2500;

/** Carries an id so repeating the same text still restarts the timer. */
export interface SnackbarMessage {
  id: number;
  text: string;
}

type SnackbarProps = {
  message: SnackbarMessage | null;
  onDismiss: () => void;
};

/** Transient message above the mini player. Auto-dismisses. */
export function Snackbar({ message, onDismiss }: SnackbarProps) {
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;
  const [shown, setShown] = useState<SnackbarMessage | null>(message);
  const progress = useSharedValue(message ? 1 : 0);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (!message) return;

    setShown(message);
    if (reducedMotion) {
      progress.value = 1;
      return;
    }
    progress.value = 0;
    progress.value = withTiming(1, {
      duration: 180,
      easing: Easing.out(Easing.cubic),
    });
  }, [message, progress, reducedMotion]);

  useEffect(() => {
    if (message !== null || !shown) return;

    if (reducedMotion) {
      setShown(null);
      return;
    }
    progress.value = withTiming(
      0,
      { duration: 140, easing: Easing.in(Easing.cubic) },
      finished => {
        if (finished) scheduleOnRN(setShown, null);
      },
    );
  }, [message, shown, progress, reducedMotion]);

  useEffect(() => {
    if (!message) return;

    const timer = setTimeout(
      () => onDismissRef.current(),
      SNACKBAR_DURATION_MS,
    );
    return () => clearTimeout(timer);
  }, [message]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * 8 }],
  }));

  if (!shown) return null;

  return (
    <View pointerEvents="none" style={styles.container}>
      <Animated.View
        accessibilityLiveRegion="polite"
        accessibilityRole="alert"
        className="max-w-full rounded-md3-lg bg-inverse-surface px-5 py-3.5"
        style={[styles.card, animatedStyle]}
      >
        <Text
          numberOfLines={2}
          className="text-body-medium text-inverse-on-surface"
        >
          {shown.text}
        </Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: MINI_PLAYER_CLEARANCE,
    alignItems: 'center',
    zIndex: 200,
  },
  card: {
    elevation: 6,
    shadowColor: '#000000',
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
});
