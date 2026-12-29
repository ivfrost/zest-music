import { Image } from 'expo-image';
import { SymbolView } from 'expo-symbols';
import type { ComponentProps, ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { ICON_SIZES } from '@/hooks/materialPalette';
import { imageSource } from '@/lib/http';

/** Separator inset that lines up with dense-row text (16 + 48 + 16). */
export const ROW_SEPARATOR_INSET = 80;

type RowIcon = ComponentProps<typeof SymbolView>['name'];

type RowProps = {
  title: string;
  subtitle?: string;
  artworkUri?: string | null;
  icon: RowIcon;
  onPress: () => void;
  onLongPress?: () => void;
  iconColor: string;
  rippleColor: string;
  trailing?: ReactNode;
  showChevron?: boolean;
  onLayout?: ComponentProps<typeof Pressable>['onLayout'];
  dense?: boolean;
  highlighted?: boolean;
};

export function Row({
  title,
  subtitle,
  artworkUri,
  icon,
  onPress,
  onLongPress,
  iconColor,
  rippleColor,
  trailing,
  showChevron = false,
  onLayout,
  dense = false,
  highlighted = false,
}: RowProps) {
  return (
    <Pressable
      onLayout={onLayout}
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      onPress={onPress}
      onLongPress={onLongPress}
      android_ripple={{ color: rippleColor }}
      style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
      className={`flex-row items-center gap-4 px-4 ${
        dense ? 'py-1.5' : 'py-2'
      } ${highlighted ? 'bg-surface-container-high' : ''}`}
    >
      <View
        className={`overflow-hidden rounded-md3-sm bg-surface-variant ${
          dense ? 'h-12 w-12' : 'h-14 w-14'
        }`}
      >
        {artworkUri ? (
          <Image
            accessible={false}
            source={imageSource(artworkUri)}
            style={{ width: '100%', height: '100%' }}
            contentFit="cover"
            cachePolicy="memory-disk"
          />
        ) : (
          <View className="h-full w-full items-center justify-center">
            <SymbolView
              name={icon}
              size={ICON_SIZES.large}
              tintColor={iconColor}
            />
          </View>
        )}
      </View>

      <View className="flex-1">
        <Text
          numberOfLines={1}
          ellipsizeMode="tail"
          className="text-body-large text-on-surface"
        >
          {title}
        </Text>
        {subtitle ? (
          <Text
            numberOfLines={1}
            ellipsizeMode="tail"
            className="mt-0.5 text-body-medium text-on-surface-variant opacity-60"
          >
            {subtitle}
          </Text>
        ) : null}
      </View>

      {trailing}

      {showChevron ? (
        <SymbolView
          name={{
            ios: 'chevron.right',
            android: 'chevron_right',
            web: 'chevron_right',
          }}
          size={ICON_SIZES.small}
          tintColor={iconColor}
        />
      ) : null}
    </Pressable>
  );
}
