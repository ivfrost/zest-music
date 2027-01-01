import { SymbolView } from 'expo-symbols';
import { Pressable, Text, View } from 'react-native';

type FilterChipProps = {
  label: string;
  dismissLabel: string;
  onDismiss: () => void;
  backgroundColor: string;
  contentColor: string;
  rippleColor: string;
};

export function FilterChip({
  label,
  dismissLabel,
  onDismiss,
  backgroundColor,
  contentColor,
  rippleColor,
}: FilterChipProps) {
  return (
    <View
      style={{ height: 48 }}
      className="max-w-[58%] shrink flex-row items-center gap-1 pl-3 pr-1"
    >
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: 8,
          bottom: 8,
          left: 0,
          right: 0,
          borderRadius: 8,
          backgroundColor,
        }}
      />
      <Text
        numberOfLines={1}
        className="shrink text-label-large font-medium"
        style={{ color: contentColor }}
      >
        {label}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={dismissLabel}
        onPress={onDismiss}
        android_ripple={{ color: rippleColor, foreground: true }}
        hitSlop={{ top: 11, bottom: 11, left: 18, right: 4 }}
        className="overflow-hidden rounded-md3-full p-1"
      >
        <SymbolView
          name={{ ios: 'xmark.circle.fill', android: 'close', web: 'close' }}
          size={18}
          tintColor={contentColor}
        />
      </Pressable>
    </View>
  );
}
