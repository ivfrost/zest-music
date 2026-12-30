import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import { withAlpha } from '@/lib/color';
import { PRESS_SCALE_BUTTON } from '@/theme/motion';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { View } from 'react-native';
import { PressableScale } from './PressableScale';

export type IconButtonVariant = 'standard' | 'tonal' | 'filled' | 'active';

type IconButtonProps = {
  icon: SymbolViewProps['name'];
  accessibilityLabel: string;
  accessibilityHint?: string;
  onPress: () => void;
  variant?: IconButtonVariant;
  selected?: boolean;
  disabled?: boolean;
  size?: number;
  iconSize?: number;
  tintColor?: string;
  weight?: SymbolViewProps['weight'];
};

export function IconButton({
  icon,
  accessibilityLabel,
  accessibilityHint,
  onPress,
  variant = 'standard',
  selected,
  disabled = false,
  size = 48,
  iconSize = 24,
  tintColor,
  weight,
}: IconButtonProps) {
  const { colors, rippleColor } = useMaterialTheme();
  // The pressable itself is the touch target: hitSlop cannot reach past a
  // parent the size of the button.
  const target = Math.max(size, 48);
  const isSelected =
    selected === true && (variant === 'standard' || variant === 'tonal');
  const effectiveVariant = isSelected ? 'active' : variant;

  let backgroundColor = 'transparent';
  let iconColor = colors.onSurfaceVariant;
  let ripple = rippleColor;

  if (effectiveVariant === 'filled') {
    backgroundColor = colors.primary;
    iconColor = colors.onPrimary;
    ripple = withAlpha(colors.onPrimary, 0.24);
  } else if (effectiveVariant === 'active') {
    backgroundColor = colors.primaryContainer;
    iconColor = colors.onPrimaryContainer;
    ripple = withAlpha(colors.onPrimaryContainer, 0.24);
  } else if (effectiveVariant === 'tonal') {
    backgroundColor = colors.surfaceContainerHigh;
    iconColor = colors.onSurface;
  }
  if (tintColor) iconColor = tintColor;

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{
        disabled: disabled || undefined,
        selected: selected !== undefined ? selected : undefined,
      }}
      disabled={disabled}
      onPress={onPress}
      android_ripple={{
        color: ripple,
        borderless: true,
        foreground: true,
        radius: size / 2,
      }}
      pressedScale={PRESS_SCALE_BUTTON}
      style={{
        width: target,
        height: target,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {/* This wrapper clips the fill to a circle. A fill added after mount
          does not keep its own corner radius on Android. */}
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          overflow: 'hidden',
        }}
      >
        <View
          style={{
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor,
            opacity: disabled ? 0.38 : 1,
          }}
        >
          <SymbolView
            name={icon}
            weight={weight}
            size={iconSize}
            tintColor={iconColor}
          />
        </View>
      </View>
    </PressableScale>
  );
}
