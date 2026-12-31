import { useEffect, useRef, useState } from 'react';
import {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

export const FADE_OUT_MS = 150;
export const FADE_IN_MS = 220;

/**
 * Fades the old value out before the new one fades in, when `swapKey` changes.
 * A new `resetKey`, meaning another song, shows its value at once.
 */
export function useFadeSwap<T>(value: T, swapKey: string, resetKey: string) {
  const reducedMotion = useReducedMotion();
  const opacity = useSharedValue(1);
  const [shown, setShown] = useState({ swapKey, resetKey });
  const fading =
    !reducedMotion && shown.resetKey === resetKey && shown.swapKey !== swapKey;
  const held = useRef(value);
  if (!fading) held.current = value;

  useEffect(() => {
    const next = { swapKey, resetKey };
    if (fading) {
      opacity.value = withTiming(0, { duration: FADE_OUT_MS }, finished => {
        if (finished) scheduleOnRN(setShown, next);
      });
      return;
    }
    if (shown.swapKey !== swapKey || shown.resetKey !== resetKey) {
      setShown(next);
    }
    // Also restores a fade that a second tap or a new song interrupted.
    opacity.value = withTiming(1, { duration: FADE_IN_MS });
  }, [fading, swapKey, resetKey, shown]);

  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return { value: fading ? held.current : value, style };
}
