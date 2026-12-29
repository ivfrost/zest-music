import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import { imageSource } from '@/lib/http';
import { getPlaylistCoverPreset } from '@/lib/playlistCovers';
import { FILLED_SYMBOL_WEIGHT } from '@/lib/symbolWeights';
import { Image } from 'expo-image';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { View } from 'react-native';

const DEFAULT_COVER_ICON = {
  ios: 'music.note.list',
  android: 'queue_music',
  web: 'queue_music',
} as const;

type PlaylistCoverProps = {
  iconKey?: string | null;
  colorKey?: string | null;
  artworkUri?: string | null;
  size: number;
  radius?: number;
  iconSize?: number;
  fallbackIcon?: SymbolViewProps['name'];
};

export function PlaylistCover({
  iconKey,
  colorKey,
  artworkUri,
  size,
  radius,
  iconSize,
  fallbackIcon,
}: PlaylistCoverProps) {
  const { colors, isDark } = useMaterialTheme();
  const rounded = radius ?? Math.round(size * 0.16);
  const preset = getPlaylistCoverPreset(iconKey, colorKey, isDark);

  if (preset) {
    return (
      <View
        style={{
          width: size,
          height: size,
          borderRadius: rounded,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: preset.background,
        }}
      >
        <SymbolView
          name={preset.icon}
          weight={preset.iconKey === 'star' ? FILLED_SYMBOL_WEIGHT : undefined}
          size={iconSize ?? Math.round(size * 0.5)}
          tintColor={preset.foreground}
        />
      </View>
    );
  }

  if (artworkUri) {
    return (
      <View
        style={{
          width: size,
          height: size,
          borderRadius: rounded,
          overflow: 'hidden',
          backgroundColor: colors.surfaceVariant,
        }}
      >
        <Image
          accessible={false}
          source={imageSource(artworkUri)}
          style={{ width: '100%', height: '100%' }}
          contentFit="cover"
          cachePolicy="memory-disk"
        />
      </View>
    );
  }

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: rounded,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.surfaceVariant,
      }}
    >
      <SymbolView
        name={fallbackIcon ?? DEFAULT_COVER_ICON}
        size={iconSize ?? Math.round(size * 0.45)}
        tintColor={colors.onSurfaceVariant}
      />
    </View>
  );
}
