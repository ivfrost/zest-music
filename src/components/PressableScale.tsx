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
  ...props
}: PressableScaleProps) {
  const reducedMotion = useReducedMotion();
  const [isPressed, setIsPressed] = useState(false);

  return (
    <Pressable
      {...props}
      onPressIn={event => {
        setIsPressed(true);
        onPressIn?.(event);
      }}
      onPressOut={event => {
        setIsPressed(false);
        onPressOut?.(event);
      }}
      style={[
        style,
        isPressed && !reducedMotion
          ? { transform: [{ scale: pressedScale }] }
          : null,
      ]}
    />
  );
}
