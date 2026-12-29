import { PRESS_SCALE_BUTTON } from '@/theme/motion';
import type { ComponentProps } from 'react';
import { Pressable, type StyleProp, type ViewStyle } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

type PressableScaleProps = Omit<ComponentProps<typeof Pressable>, 'style'> & {
  pressedScale?: number;
  style?: StyleProp<ViewStyle>;
};

export function PressableScale({
  pressedScale = PRESS_SCALE_BUTTON,
  style,
  ...props
}: PressableScaleProps) {
  const reducedMotion = useReducedMotion();

  return (
    <Pressable
      {...props}
      style={({ pressed }) => [
        style,
        pressed && !reducedMotion
          ? { transform: [{ scale: pressedScale }] }
          : null,
      ]}
    />
  );
}
