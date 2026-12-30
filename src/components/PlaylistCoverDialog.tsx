import { updatePlaylistCover } from '@/db/library';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import { type PlaylistSummary, useLibraryDatabase } from '@/hooks/usePlaylists';
import { artworkModeCover, chosenFavoritesCover } from '@/lib/favoritesCover';
import {
  DEFAULT_PLAYLIST_COVER,
  PLAYLIST_COVER_COLORS,
  PLAYLIST_COVER_ICONS,
  type PlaylistCoverColorKey,
  type PlaylistCoverIconKey,
  isPlaylistCoverColorKey,
  isPlaylistCoverIconKey,
} from '@/lib/playlistCovers';
import { FILLED_SYMBOL_WEIGHT } from '@/lib/symbolWeights';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { ScrollView, Switch, Text, View } from 'react-native';
import { CenteredDialog } from './CenteredDialog';
import { PlaylistCover } from './PlaylistCover';
import { PressableScale } from './PressableScale';

export type PlaylistCoverSongOption = {
  id: string;
  title: string;
  artworkUri: string | null;
};

type PlaylistCoverDialogProps = {
  visible: boolean;
  playlist: PlaylistSummary | null;
  artworkUri?: string | null;
  coverSongs?: readonly PlaylistCoverSongOption[];
  onClose: () => void;
  onResult: (message: string) => void;
};

function rowsOf<T>(items: readonly T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    rows.push(items.slice(index, index + size));
  }
  return rows;
}

const ICON_ROWS = rowsOf(PLAYLIST_COVER_ICONS, 6);
const COLOR_ROWS = rowsOf(PLAYLIST_COVER_COLORS, 6);

export function PlaylistCoverDialog({
  visible,
  playlist,
  artworkUri,
  coverSongs = [],
  onClose,
  onResult,
}: PlaylistCoverDialogProps) {
  const db = useLibraryDatabase();
  const { colors, isDark, rippleColor } = useMaterialTheme();
  const [isAutomatic, setIsAutomatic] = useState(true);
  const [iconKey, setIconKey] = useState<PlaylistCoverIconKey>(
    DEFAULT_PLAYLIST_COVER.icon,
  );
  const [colorKey, setColorKey] = useState<PlaylistCoverColorKey>(
    DEFAULT_PLAYLIST_COVER.color,
  );
  const [coverSongId, setCoverSongId] = useState<string | null>(
    playlist?.coverSongId ?? null,
  );
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isFavorites = Boolean(playlist?.isFavorites);
  const hasChosenCoverSong = Boolean(coverSongId);
  const selectedSong =
    coverSongs.find(song => song.id === coverSongId) ?? coverSongs[0] ?? null;
  const previewArtworkUri = isAutomatic
    ? selectedSong
      ? selectedSong.artworkUri
      : artworkUri
    : artworkUri;

  useEffect(() => {
    if (!visible) return;

    setCoverSongId(
      playlist?.coverSongId &&
        (playlist.isFavorites || playlist.coverSongId !== playlist.firstSongId)
        ? playlist.coverSongId
        : null,
    );
    const storedIcon = playlist?.coverIcon;
    const storedColor = playlist?.coverColor;
    if (playlist?.isFavorites) {
      const chosen = chosenFavoritesCover(
        playlist.coverIcon,
        playlist.coverColor,
      );
      setIsAutomatic(playlist.coverIcon !== chosen.icon);
      setIconKey(chosen.icon as PlaylistCoverIconKey);
      setColorKey(chosen.color as PlaylistCoverColorKey);
    } else {
      const hasCustomCover =
        isPlaylistCoverIconKey(storedIcon) &&
        isPlaylistCoverColorKey(storedColor);
      setIsAutomatic(!hasCustomCover);
      setIconKey(
        isPlaylistCoverIconKey(storedIcon)
          ? storedIcon
          : DEFAULT_PLAYLIST_COVER.icon,
      );
      setColorKey(
        isPlaylistCoverColorKey(storedColor)
          ? storedColor
          : DEFAULT_PLAYLIST_COVER.color,
      );
    }
    setIsBusy(false);
    setError(null);
  }, [visible, playlist]);

  const save = async (cover: { icon: string; color: string } | null) => {
    if (!playlist || isBusy) return;

    setIsBusy(true);
    try {
      await updatePlaylistCover(
        db,
        playlist.id,
        cover,
        coverSongs.length > 0 ? coverSongId : undefined,
      );
      onResult(isAutomatic ? 'Cover set to song artwork' : 'Cover updated');
      onClose();
    } catch (cause) {
      console.warn('[Playlists] Could not update cover', cause);
      setError('Could not update the cover');
      setIsBusy(false);
    }
  };

  const activeIcon = PLAYLIST_COVER_ICONS.find(item => item.key === iconKey);
  const activeColor = PLAYLIST_COVER_COLORS.find(item => item.key === colorKey);

  return (
    <CenteredDialog visible={visible} title="Playlist cover" onClose={onClose}>
      <View style={{ paddingHorizontal: 24, paddingBottom: 24 }}>
        <View
          className="flex-row items-center"
          style={{ marginBottom: 20, columnGap: 16 }}
        >
          <PlaylistCover
            iconKey={isAutomatic ? null : iconKey}
            colorKey={isAutomatic ? null : colorKey}
            artworkUri={previewArtworkUri}
            fallback={isFavorites ? { icon: iconKey, color: colorKey } : null}
            size={88}
          />
          <View className="flex-1">
            <Text
              numberOfLines={2}
              className="text-title-medium font-medium text-on-surface"
            >
              {playlist?.title ?? ''}
            </Text>
            <Text
              numberOfLines={1}
              className="mt-1 text-body-medium text-on-surface-variant"
            >
              {isAutomatic
                ? hasChosenCoverSong && selectedSong
                  ? `Song artwork (${selectedSong.title})`
                  : 'Song artwork (first song)'
                : `${activeIcon?.label} · ${activeColor?.label}`}
            </Text>
          </View>
        </View>

        <View
          className="flex-row items-center"
          style={{ marginBottom: 20, columnGap: 16 }}
        >
          <View className="flex-1">
            <Text className="text-body-large text-on-surface">
              Song artwork
            </Text>
            <Text className="mt-0.5 text-body-medium text-on-surface-variant">
              {hasChosenCoverSong
                ? 'Use the artwork of the song chosen as cover'
                : "Use the first song's artwork"}
            </Text>
          </View>
          <Switch
            accessibilityLabel="Song artwork"
            value={isAutomatic}
            disabled={isBusy}
            onValueChange={setIsAutomatic}
            trackColor={{ false: colors.outlineVariant, true: colors.primary }}
            thumbColor={isAutomatic ? colors.onPrimary : colors.outline}
            ios_backgroundColor={colors.outlineVariant}
          />
        </View>

        {isAutomatic && coverSongs.length > 1 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginBottom: 20 }}
            contentContainerStyle={{ columnGap: 8, paddingRight: 4 }}
          >
            {coverSongs.map((song, index) => {
              const selected = (coverSongId ?? coverSongs[0]?.id) === song.id;
              return (
                <PressableScale
                  key={song.id}
                  accessibilityRole="radio"
                  accessibilityLabel={`Use artwork from ${song.title}`}
                  accessibilityState={{ checked: selected }}
                  disabled={isBusy}
                  // Favorites stores the exact song, so unfavoriting it
                  // cannot move the cover to another one.
                  onPress={() =>
                    setCoverSongId(index === 0 && !isFavorites ? null : song.id)
                  }
                  style={{
                    borderRadius: 14,
                    borderWidth: 2,
                    borderColor: selected ? colors.primary : 'transparent',
                    padding: 2,
                  }}
                >
                  <PlaylistCover
                    iconKey={null}
                    colorKey={null}
                    artworkUri={song.artworkUri}
                    size={48}
                    radius={10}
                  />
                </PressableScale>
              );
            })}
          </ScrollView>
        ) : null}

        {!isAutomatic ? (
          <>
            <Text
              className="text-label-large font-medium text-on-surface-variant"
              style={{ marginBottom: 8 }}
            >
              Icon
            </Text>
            <View style={{ marginBottom: 20, rowGap: 8 }}>
              {ICON_ROWS.map(row => (
                <View key={row[0].key} className="flex-row justify-between">
                  {row.map(item => {
                    const selected = item.key === iconKey;
                    return (
                      <PressableScale
                        key={item.key}
                        accessibilityRole="radio"
                        accessibilityLabel={item.label}
                        accessibilityState={{ checked: selected }}
                        disabled={isBusy}
                        hitSlop={2}
                        onPress={() => setIconKey(item.key)}
                        android_ripple={{
                          color: rippleColor,
                        }}
                        className="items-center justify-center rounded-md3-full"
                        style={{
                          width: 44,
                          height: 44,
                          backgroundColor: selected
                            ? colors.primaryContainer
                            : colors.surfaceContainerHigh,
                        }}
                      >
                        <SymbolView
                          name={item.icon}
                          weight={
                            item.key === 'star'
                              ? FILLED_SYMBOL_WEIGHT
                              : undefined
                          }
                          size={22}
                          tintColor={
                            selected
                              ? colors.onPrimaryContainer
                              : colors.onSurfaceVariant
                          }
                        />
                      </PressableScale>
                    );
                  })}
                </View>
              ))}
            </View>

            <Text
              className="text-label-large font-medium text-on-surface-variant"
              style={{ marginBottom: 8 }}
            >
              Background
            </Text>
            <View style={{ marginBottom: 20, rowGap: 10 }}>
              {COLOR_ROWS.map(row => (
                <View key={row[0].key} className="flex-row justify-between">
                  {row.map(color => {
                    const selected = color.key === colorKey;
                    const palette = isDark ? color.dark : color.light;
                    return (
                      <PressableScale
                        key={color.key}
                        accessibilityRole="radio"
                        accessibilityLabel={color.label}
                        accessibilityState={{ checked: selected }}
                        disabled={isBusy}
                        hitSlop={2}
                        onPress={() => setColorKey(color.key)}
                        android_ripple={{
                          color: rippleColor,
                        }}
                        className="items-center justify-center rounded-md3-full"
                        style={{
                          width: 44,
                          height: 44,
                          backgroundColor: palette.background,
                          borderWidth: selected ? 2 : 0,
                          borderColor: colors.primary,
                        }}
                      >
                        {selected ? (
                          <SymbolView
                            name={{
                              ios: 'checkmark',
                              android: 'check',
                              web: 'check',
                            }}
                            size={20}
                            tintColor={palette.foreground}
                          />
                        ) : null}
                      </PressableScale>
                    );
                  })}
                </View>
              ))}
            </View>
          </>
        ) : null}

        {error ? (
          <Text
            className="text-body-medium text-error"
            style={{ marginBottom: 8 }}
          >
            {error}
          </Text>
        ) : null}

        <View
          className="flex-row items-center justify-end"
          style={{ columnGap: 8 }}
        >
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="Cancel"
            hitSlop={{ top: 3, bottom: 3 }}
            onPress={onClose}
            android_ripple={{ color: rippleColor }}
            className="min-h-12 items-center justify-center rounded-md3-full px-3"
          >
            <Text className="text-label-large font-semibold text-primary">
              Cancel
            </Text>
          </PressableScale>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="Save cover"
            disabled={isBusy}
            accessibilityState={{ disabled: isBusy }}
            hitSlop={{ top: 3, bottom: 3 }}
            onPress={() =>
              void save(
                !isAutomatic
                  ? { icon: iconKey, color: colorKey }
                  : isFavorites
                    ? artworkModeCover({ icon: iconKey, color: colorKey })
                    : null,
              )
            }
            android_ripple={{ color: rippleColor }}
            className="min-h-12 items-center justify-center overflow-hidden rounded-md3-full bg-primary px-5"
            style={{ opacity: isBusy ? 0.38 : 1 }}
          >
            <Text className="text-label-large font-semibold text-on-primary">
              Save
            </Text>
          </PressableScale>
        </View>
      </View>
    </CenteredDialog>
  );
}
