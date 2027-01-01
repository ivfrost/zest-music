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
import { PressableScale } from './PressableScale';

const SNACKBAR_DURATION_MS = 2500;
const ACTION_SNACKBAR_DURATION_MS = 6000;

export interface SnackbarAction {
  label: string;
  onPress: () => void;
}

/** Carries an id so repeating the same text still restarts the timer. */
export interface SnackbarMessage {
  id: number;
  text: string;
  action?: SnackbarAction;
}

type SnackbarProps = {
  message: SnackbarMessage | null;
  onDismiss: () => void;
  /** Distance from the bottom of the parent. */
  bottom?: number;
};

/** Transient message above the mini player. Auto-dismisses. */
export function Snackbar({
  message,
  onDismiss,
  bottom = MINI_PLAYER_CLEARANCE,
}: SnackbarProps) {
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

    const duration = message.action
      ? ACTION_SNACKBAR_DURATION_MS
      : SNACKBAR_DURATION_MS;
    const timer = setTimeout(() => onDismissRef.current(), duration);
    return () => clearTimeout(timer);
  }, [message]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * 8 }],
  }));

  if (!shown) return null;
  const hasAction = Boolean(shown.action);

  return (
    <View
      pointerEvents={hasAction ? 'box-none' : 'none'}
      style={[styles.container, { bottom }]}
    >
      <Animated.View
        pointerEvents={hasAction ? 'auto' : 'none'}
        accessibilityLiveRegion="polite"
        accessibilityRole="alert"
        className="max-w-full flex-row items-center gap-3 rounded-md3-lg bg-inverse-surface py-3 pl-5 pr-3"
        style={[styles.card, animatedStyle]}
      >
        <Text
          numberOfLines={2}
          className="flex-1 text-body-medium text-inverse-on-surface"
        >
          {shown.text}
        </Text>
        {shown.action ? (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={shown.action.label}
            onPress={() => {
              shown.action?.onPress();
              onDismissRef.current();
            }}
            className="min-h-12 items-center justify-center rounded-md3-full bg-primary px-5"
          >
            <Text className="text-label-large font-semibold text-on-primary">
              {shown.action.label}
            </Text>
          </PressableScale>
        ) : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: 16,
    right: 16,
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
