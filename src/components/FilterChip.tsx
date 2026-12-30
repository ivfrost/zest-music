import { SymbolView } from 'expo-symbols';
import { useRef } from 'react';
import { Pressable, Text } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

type FilterChipProps = {
  label: string;
  dismissLabel: string;
  onDismiss: () => void;
  backgroundColor: string;
  contentColor: string;
  rippleColor: string;
};

const DISMISS_DISTANCE = 48;
const DISMISS_VELOCITY = 500;

export function FilterChip({
  label,
  dismissLabel,
  onDismiss,
  backgroundColor,
  contentColor,
  rippleColor,
}: FilterChipProps) {
  const translateX = useSharedValue(0);
  const reducedMotion = useReducedMotion();
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;
  const dismiss = () => onDismissRef.current();

  const swipe = usePanGesture({
    activeOffsetX: [-10, 10],
    failOffsetY: [-12, 12],
    onUpdate: event => {
      if (event.translationX < 0) translateX.value = event.translationX;
    },
    onDeactivate: event => {
      const shouldDismiss =
        !event.canceled &&
        (event.translationX < -DISMISS_DISTANCE ||
          event.velocityX < -DISMISS_VELOCITY);

      if (!shouldDismiss) {
        translateX.value = reducedMotion ? 0 : withTiming(0, { duration: 160 });
        return;
      }

      if (reducedMotion) {
        translateX.value = 0;
        scheduleOnRN(dismiss);
        return;
      }

      translateX.value = withTiming(-240, { duration: 160 }, finished => {
        if (finished) scheduleOnRN(dismiss);
      });
    },
  });

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  return (
    <GestureDetector gesture={swipe}>
      <Animated.View
        style={[{ backgroundColor }, animatedStyle]}
        className="max-w-[58%] shrink flex-row items-center gap-1 overflow-hidden rounded-md3-full py-2 pl-4 pr-1"
      >
        <Text
          numberOfLines={1}
          className="shrink text-label-large font-semibold"
          style={{ color: contentColor }}
        >
          {label}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={dismissLabel}
          onPress={() => onDismissRef.current()}
          android_ripple={{ color: rippleColor, foreground: true }}
          hitSlop={8}
          className="overflow-hidden rounded-md3-full p-1"
        >
          <SymbolView
            name={{ ios: 'xmark.circle.fill', android: 'close', web: 'close' }}
            size={16}
            tintColor={contentColor}
          />
        </Pressable>
      </Animated.View>
    </GestureDetector>
  );
}
