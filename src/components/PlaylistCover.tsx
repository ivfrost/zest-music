import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import { imageSource } from '@/lib/http';
import { getPlaylistCoverPreset } from '@/lib/playlistCovers';
import { FILLED_SYMBOL_WEIGHT } from '@/lib/symbolWeights';
import { Image } from 'expo-image';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useState } from 'react';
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
  /** Preset shown when there is no artwork or it cannot be read. */
  fallback?: { icon: string; color: string } | null;
  /** Marks the corner with a star unless the square already shows one. */
  starBadge?: boolean;
};

export function PlaylistCover({
  starBadge = false,
  ...props
}: PlaylistCoverProps) {
  const { colors, isDark } = useMaterialTheme();
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const artworkUri =
    props.artworkUri === failedUri ? null : (props.artworkUri ?? null);
  const preset =
    getPlaylistCoverPreset(props.iconKey, props.colorKey, isDark) ??
    (artworkUri
      ? null
      : getPlaylistCoverPreset(
          props.fallback?.icon,
          props.fallback?.color,
          isDark,
        ));
  const square = (
    <CoverSquare
      {...props}
      preset={preset}
      artworkUri={artworkUri}
      onArtworkError={() => setFailedUri(artworkUri)}
    />
  );

  if (!starBadge || preset?.iconKey === 'star') return square;

  return (
    <View>
      {square}
      <View
        className="absolute -bottom-1 -right-1 items-center justify-center rounded-md3-full bg-primary"
        style={{ width: 20, height: 20 }}
      >
        <SymbolView
          name={{ ios: 'star.fill', android: 'star', web: 'star' }}
          weight={FILLED_SYMBOL_WEIGHT}
          size={14}
          tintColor={colors.onPrimary}
        />
      </View>
    </View>
  );
}

function CoverSquare({
  preset,
  artworkUri,
  onArtworkError,
  size,
  radius,
  iconSize,
  fallbackIcon,
}: Omit<PlaylistCoverProps, 'starBadge'> & {
  preset: ReturnType<typeof getPlaylistCoverPreset>;
  onArtworkError: () => void;
}) {
  const { colors } = useMaterialTheme();
  const rounded = radius ?? Math.round(size * 0.16);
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
          onError={onArtworkError}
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
