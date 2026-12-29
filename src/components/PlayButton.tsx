import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import { withAlpha } from '@/lib/color';
import { PRESS_SCALE_BUTTON, pressSpring } from '@/theme/motion';
import { SymbolView } from 'expo-symbols';
import { useEffect } from 'react';
import { Text } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { PressableScale } from './PressableScale';

const PLAY_ICON = {
  ios: 'play.fill',
  android: 'play_arrow',
  web: 'play_arrow',
} as const;

const PAUSE_ICON = {
  ios: 'pause.fill',
  android: 'pause',
  web: 'pause',
} as const;

type PlayButtonProps = {
  onPress: () => void;
  accessibilityLabel: string;
  variant?: 'pill' | 'circle';
  label?: string;
  isPlaying?: boolean;
  size?: number;
  disabled?: boolean;
  iconSize?: number;
};

export function PlayButton({
  onPress,
  accessibilityLabel,
  variant = 'pill',
  label = 'Play',
  isPlaying = false,
  size = 80,
  disabled = false,
  iconSize,
}: PlayButtonProps) {
  const { colors, rippleColor } = useMaterialTheme();
  const reducedMotion = useReducedMotion();
  const isCircle = variant === 'circle';
  const resolvedIconSize =
    iconSize ?? (isCircle ? Math.round(size * 0.45) : 20);
  const iconScale = useSharedValue(1);
  const iconOpacity = useSharedValue(1);

  useEffect(() => {
    if (reducedMotion) {
      iconScale.value = 1;
      iconOpacity.value = 1;
      return;
    }
    iconScale.value = 0.8;
    iconOpacity.value = 0.5;
    iconScale.value = withSpring(1, pressSpring);
    iconOpacity.value = withTiming(1, { duration: 140 });
  }, [isPlaying, reducedMotion, iconScale, iconOpacity]);

  const iconAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: iconScale.value }],
    opacity: iconOpacity.value,
  }));

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: disabled || undefined }}
      disabled={disabled}
      onPress={onPress}
      android_ripple={{
        color: withAlpha(colors.onPrimary, 0.24),
      }}
      pressedScale={PRESS_SCALE_BUTTON}
      style={{
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        backgroundColor: colors.primary,
        borderRadius: isCircle ? size / 2 : 24,
        opacity: disabled ? 0.38 : 1,
        ...(isCircle
          ? { width: size, height: size }
          : {
              height: 48,
              paddingHorizontal: 20,
              flexDirection: 'row',
              gap: 8,
            }),
      }}
    >
      {isCircle ? (
        <Animated.View style={iconAnimatedStyle}>
          <SymbolView
            name={isPlaying ? PAUSE_ICON : PLAY_ICON}
            size={resolvedIconSize}
            tintColor={colors.onPrimary}
          />
        </Animated.View>
      ) : (
        <>
          <SymbolView
            name={PLAY_ICON}
            size={resolvedIconSize}
            tintColor={colors.onPrimary}
          />
          <Text
            className="text-label-large font-semibold"
            style={{ color: colors.onPrimary }}
          >
            {label}
          </Text>
        </>
      )}
    </PressableScale>
  );
}
