import { PlaylistCover } from '@/components/PlaylistCover';
import { PressableScale } from '@/components/PressableScale';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import type { PlaylistSummary } from '@/hooks/usePlaylists';
import { PRESS_SCALE_ROW } from '@/theme/motion';
import { SymbolView } from 'expo-symbols';
import { Text, View } from 'react-native';

const DISCOVER_ICON = {
  ios: 'safari',
  android: 'explore',
  web: 'explore',
} as const;

const COVER_SIZE = 48;
// Matches the artwork of a now-playing row.
const COVER_RADIUS = 14;

type PlaylistTilesProps = {
  /** Undefined only until the playlist query has answered. */
  favorites: PlaylistSummary | undefined;
  favoritesArtworkUri: string | null;
  onOpenFavorites: () => void;
  onLongPressFavorites: () => void;
  /** Omit to hide Discover; Favorites then takes the full width. */
  onOpenDiscover?: () => void;
};

export function PlaylistTiles({
  favorites,
  favoritesArtworkUri,
  onOpenFavorites,
  onLongPressFavorites,
  onOpenDiscover,
}: PlaylistTilesProps) {
  const { colors, rippleColor } = useMaterialTheme();
  const count = favorites?.songCount ?? 0;
  const countLabel = count === 1 ? '1 song' : `${count} songs`;

  return (
    <View className="mt-3 flex-row gap-2">
      <View className="flex-[2] overflow-hidden rounded-md3-xl bg-secondary-container">
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={`Favorites, ${countLabel}`}
          onPress={onOpenFavorites}
          onLongPress={onLongPressFavorites}
          android_ripple={{ color: rippleColor }}
          pressedScale={PRESS_SCALE_ROW}
          className="grow flex-row items-center gap-4 p-3"
        >
          <PlaylistCover
            iconKey={favorites?.coverIcon}
            colorKey={favorites?.coverColor}
            artworkUri={favoritesArtworkUri}
            fallback={favorites?.coverFallback}
            size={COVER_SIZE}
            radius={COVER_RADIUS}
          />
          <View className="flex-1">
            <Text
              numberOfLines={1}
              className="text-body-large font-medium text-on-secondary-container"
            >
              Favorites
            </Text>
            <Text
              numberOfLines={1}
              className="text-body-medium text-on-secondary-container"
            >
              {countLabel}
            </Text>
          </View>
        </PressableScale>
      </View>

      {onOpenDiscover ? (
        <View className="flex-1 overflow-hidden rounded-md3-xl border border-outline-variant">
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="Discover"
            onPress={onOpenDiscover}
            android_ripple={{ color: rippleColor }}
            pressedScale={PRESS_SCALE_ROW}
            className="grow items-center justify-center gap-1 p-3"
          >
            <SymbolView
              name={DISCOVER_ICON}
              size={24}
              tintColor={colors.onSurfaceVariant}
            />
            <Text
              numberOfLines={1}
              className="text-label-large font-medium text-on-surface"
            >
              Discover
            </Text>
          </PressableScale>
        </View>
      ) : null}
    </View>
  );
}
