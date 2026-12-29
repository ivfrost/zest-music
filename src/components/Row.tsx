import { ICON_SIZES } from '@/hooks/materialPalette';
import { imageSource } from '@/lib/http';
import { getPlaylistCoverPreset } from '@/lib/playlistCovers';
import { PRESS_SCALE_ROW } from '@/theme/motion';
import { Image } from 'expo-image';
import { SymbolView } from 'expo-symbols';
import type { ComponentProps, ReactNode } from 'react';
import { Text, View } from 'react-native';
import { PressableScale } from './PressableScale';

/** Separator inset that lines up with row text (14 + 48 + 14). */
export const ROW_SEPARATOR_INSET = 76;

export const ROW_ARTWORK_SIZE = 48;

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
  onLayout?: ComponentProps<typeof PressableScale>['onLayout'];
  dense?: boolean;
  highlighted?: boolean;
  focused?: boolean;
  coverIcon?: string | null;
  coverColor?: string | null;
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
  focused = false,
  coverIcon,
  coverColor,
}: RowProps) {
  const coverPreset = getPlaylistCoverPreset(coverIcon, coverColor);

  return (
    <PressableScale
      onLayout={onLayout}
      accessibilityRole="button"
      accessibilityLabel={[title, subtitle, highlighted ? 'now playing' : null]
        .filter(Boolean)
        .join(', ')}
      accessibilityState={{ selected: highlighted || undefined }}
      onPress={onPress}
      onLongPress={onLongPress}
      android_ripple={{ color: rippleColor }}
      pressedScale={PRESS_SCALE_ROW}
      style={
        highlighted
          ? {
              marginHorizontal: 4,
              marginVertical: 0.5,
              paddingHorizontal: 10,
              paddingVertical: 5.25,
              borderRadius: 24,
              elevation: 4,
              shadowColor: '#000000',
              shadowOpacity: 0.2,
              shadowRadius: 8,
              shadowOffset: { width: 0, height: 3 },
            }
          : undefined
      }
      className={`flex-row items-center gap-4 ${
        highlighted
          ? 'bg-secondary-container'
          : `px-4 ${dense ? 'py-1.5' : 'py-2'}`
      } ${focused && !highlighted ? 'bg-surface-container-high' : ''}`}
    >
      <View
        style={[
          { width: ROW_ARTWORK_SIZE, height: ROW_ARTWORK_SIZE },
          highlighted ? { borderRadius: 14 } : undefined,
          coverPreset ? { backgroundColor: coverPreset.background } : undefined,
        ]}
        className={`overflow-hidden ${highlighted ? '' : 'rounded-md3-sm'} ${
          coverPreset ? '' : 'bg-surface-variant'
        }`}
      >
        {coverPreset ? (
          <View className="h-full w-full items-center justify-center">
            <SymbolView
              name={coverPreset.icon}
              size={ICON_SIZES.large}
              tintColor={coverPreset.foreground}
            />
          </View>
        ) : artworkUri ? (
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
          className={`text-body-large ${
            highlighted
              ? 'font-semibold text-on-secondary-container'
              : 'font-medium text-on-surface'
          }`}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text
            numberOfLines={1}
            ellipsizeMode="tail"
            className={`mt-0.5 text-body-medium ${
              highlighted
                ? 'text-on-secondary-container'
                : 'text-on-surface-variant'
            }`}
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
    </PressableScale>
  );
}
