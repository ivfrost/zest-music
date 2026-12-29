import { PRESS_SCALE_BUTTON, pressSpring } from '@/theme/motion';
import { cssInterop } from 'nativewind';
import type { ComponentProps } from 'react';
import { Pressable, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

type PressableScaleProps = Omit<ComponentProps<typeof Pressable>, 'style'> & {
  pressedScale?: number;
  style?: StyleProp<ViewStyle>;
};

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
cssInterop(AnimatedPressable, { className: 'style' });

export function PressableScale({
  pressedScale = PRESS_SCALE_BUTTON,
  onPressIn,
  onPressOut,
  style,
  ...props
}: PressableScaleProps) {
  const scale = useSharedValue(1);
  const reducedMotion = useReducedMotion();
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <AnimatedPressable
      {...props}
      style={[style, animatedStyle]}
      onPressIn={event => {
        if (!reducedMotion) {
          scale.value = withSpring(pressedScale, pressSpring);
        }
        onPressIn?.(event);
      }}
      onPressOut={event => {
        if (!reducedMotion) {
          scale.value = withSpring(1, pressSpring);
        }
        onPressOut?.(event);
      }}
    />
  );
}
