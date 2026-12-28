import { useEffect, useState } from 'react';
import {
  type LayoutChangeEvent,
  type StyleProp,
  Text,
  type TextStyle,
  View,
} from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

type MarqueeTextProps = {
  children: string;
  textClassName?: string;
  textStyle?: StyleProp<TextStyle>;
  containerClassName?: string;
};

const PAUSE_MS = 1200;
const MIN_SCROLL_MS = 2400;
const MAX_SCROLL_MS = 9000;
const PIXELS_PER_SECOND = 30;
const MEASURE_WIDTH = 10000;

export function MarqueeText({
  children,
  textClassName,
  textStyle,
  containerClassName,
}: MarqueeTextProps) {
  const [containerWidth, setContainerWidth] = useState(0);
  const [textWidth, setTextWidth] = useState(0);
  const offset = useSharedValue(0);
  const reducedMotion = useReducedMotion();

  const overflow = Math.max(0, textWidth - containerWidth);
  const shouldScroll = overflow > 4 && !reducedMotion;

  useEffect(() => {
    if (!shouldScroll) {
      cancelAnimation(offset);
      offset.value = 0;
      return;
    }

    const duration = Math.max(
      MIN_SCROLL_MS,
      Math.min(MAX_SCROLL_MS, (overflow / PIXELS_PER_SECOND) * 1000),
    );
    offset.value = withRepeat(
      withSequence(
        withDelay(PAUSE_MS, withTiming(0, { duration: 0 })),
        withDelay(
          PAUSE_MS,
          withTiming(-overflow, {
            duration,
            easing: Easing.inOut(Easing.quad),
          }),
        ),
        withDelay(
          PAUSE_MS,
          withTiming(0, { duration, easing: Easing.inOut(Easing.quad) }),
        ),
      ),
      -1,
      false,
    );

    return () => cancelAnimation(offset);
  }, [offset, overflow, shouldScroll]);

  useEffect(() => {
    setTextWidth(0);
  }, [children]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: offset.value }],
  }));

  const handleContainerLayout = (event: LayoutChangeEvent) => {
    setContainerWidth(event.nativeEvent.layout.width);
  };

  return (
    <View
      onLayout={handleContainerLayout}
      className={`overflow-hidden ${containerClassName ?? ''}`}
    >
      <Animated.View
        style={[
          { width: textWidth > 0 ? textWidth : undefined },
          animatedStyle,
        ]}
      >
        <Text
          numberOfLines={1}
          className={textClassName}
          style={textStyle}
          ellipsizeMode="clip"
        >
          {children}
        </Text>
      </Animated.View>
      <View
        pointerEvents="none"
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: MEASURE_WIDTH,
          opacity: 0,
        }}
      >
        <Text
          numberOfLines={1}
          className={textClassName}
          style={textStyle}
          onTextLayout={event => {
            const width = event.nativeEvent.lines[0]?.width ?? 0;
            if (width > 0) setTextWidth(width);
          }}
        >
          {children}
        </Text>
      </View>
    </View>
  );
}
