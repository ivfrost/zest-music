import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import { withAlpha } from '@/lib/color';
import { indicatorSpring } from '@/theme/motion';
import { useEffect, useRef, useState } from 'react';
import { type LayoutChangeEvent, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { PressableScale } from './PressableScale';

type SegmentedControlOption<T extends string> = {
  value: T;
  label: string;
};

type SegmentedControlProps<T extends string> = {
  options: readonly SegmentedControlOption<T>[];
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel?: string;
  role?: 'tab' | 'radio';
};

const INSET = 4;

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
  role = 'radio',
}: SegmentedControlProps<T>) {
  const { colors, rippleColor } = useMaterialTheme();
  const reducedMotion = useReducedMotion();
  const [width, setWidth] = useState(0);
  const segmentWidth = width > 0 ? width / options.length : 0;
  const index = Math.max(
    0,
    options.findIndex(option => option.value === value),
  );
  const translateX = useSharedValue(0);
  const didLayout = useRef(false);

  useEffect(() => {
    if (segmentWidth === 0) return;
    const target = index * segmentWidth;
    if (!didLayout.current) {
      didLayout.current = true;
      translateX.value = target;
      return;
    }
    translateX.value = reducedMotion
      ? target
      : withSpring(target, indicatorSpring);
  }, [index, reducedMotion, segmentWidth, translateX]);

  const indicatorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const handleLayout = (event: LayoutChangeEvent) => {
    setWidth(event.nativeEvent.layout.width);
  };

  return (
    <View
      onLayout={handleLayout}
      accessibilityLabel={accessibilityLabel}
      className="h-12 flex-row overflow-hidden rounded-md3-full bg-surface-container"
    >
      {segmentWidth > 0 ? (
        <Animated.View
          pointerEvents="none"
          className="absolute rounded-md3-full bg-primary-container"
          style={[
            {
              top: INSET,
              bottom: INSET,
              left: INSET,
              width: segmentWidth - INSET * 2,
            },
            indicatorStyle,
          ]}
        />
      ) : null}
      {options.map(option => {
        const selected = option.value === value;
        return (
          <View
            key={option.value}
            className="flex-1 overflow-hidden rounded-md3-full"
            style={{
              marginHorizontal: INSET,
              marginVertical: INSET,
            }}
          >
            <PressableScale
              accessibilityRole={role}
              accessibilityState={
                role === 'tab' ? { selected } : { checked: selected }
              }
              accessibilityLabel={option.label}
              onPress={() => onChange(option.value)}
              android_ripple={{
                color: selected
                  ? withAlpha(colors.onPrimaryContainer, 0.16)
                  : rippleColor,
                borderless: true,
              }}
              className="flex-1 items-center justify-center rounded-md3-full"
            >
              <Text
                numberOfLines={1}
                className={`text-label-large ${
                  selected
                    ? 'font-semibold text-on-primary-container'
                    : 'font-medium text-on-surface-variant'
                }`}
              >
                {option.label}
              </Text>
            </PressableScale>
          </View>
        );
      })}
    </View>
  );
}
