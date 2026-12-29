import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { Pressable, View } from 'react-native';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';

type HeaderIconButtonProps = {
  accessibilityLabel: string;
  icon: SymbolViewProps['name'];
  onPress: () => void;
};

export function HeaderIconButton({
  accessibilityLabel,
  icon,
  onPress,
}: HeaderIconButtonProps) {
  const { colors, rippleColor } = useMaterialTheme();

  return (
    <View className="h-12 w-12 overflow-hidden rounded-md3-full">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={onPress}
        android_ripple={{ color: rippleColor, borderless: true }}
        style={({ pressed }) => (pressed ? { opacity: 0.6 } : undefined)}
        className="h-full w-full items-center justify-center"
      >
        <SymbolView name={icon} size={24} tintColor={colors.onSurface} />
      </Pressable>
    </View>
  );
}
