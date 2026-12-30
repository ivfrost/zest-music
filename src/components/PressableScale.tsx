import { PRESS_SCALE_BUTTON } from '@/theme/motion';
import type { ComponentProps } from 'react';
import { useState } from 'react';
import { Pressable, type StyleProp, type ViewStyle } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

type PressableScaleProps = Omit<ComponentProps<typeof Pressable>, 'style'> & {
  pressedScale?: number;
  style?: StyleProp<ViewStyle>;
};

export function PressableScale({
  pressedScale = PRESS_SCALE_BUTTON,
  style,
  onPressIn,
  onPressOut,
  android_ripple,
  ...props
}: PressableScaleProps) {
  const reducedMotion = useReducedMotion();
  const [isPressed, setIsPressed] = useState(false);
  // Android does not clip a background ripple to borderRadius. A foreground
  // ripple on an overflow-hidden view does follow the corners. A borderless
  // ripple is left unclipped on purpose.
  const clipsRipple = android_ripple != null && !android_ripple.borderless;

  return (
    <Pressable
      {...props}
      android_ripple={
        clipsRipple ? { ...android_ripple, foreground: true } : android_ripple
      }
      onPressIn={event => {
        setIsPressed(true);
        onPressIn?.(event);
      }}
      onPressOut={event => {
        setIsPressed(false);
        onPressOut?.(event);
      }}
      style={[
        clipsRipple ? { overflow: 'hidden' } : null,
        style,
        isPressed && !reducedMotion
          ? { transform: [{ scale: pressedScale }] }
          : null,
      ]}
    />
  );
}
