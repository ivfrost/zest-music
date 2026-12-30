import { ActionSheet } from '@/components/ActionSheet';
import { ArtistRow } from '@/components/ArtistRow';
import {
  FILTER_ICON,
  FilterDropdown,
  SORT_ICON,
} from '@/components/FilterDropdown';
import { LastPlayedLabel } from '@/components/LastPlayedLabel';
import { ListCard } from '@/components/ListCard';
import { ListEmptyText } from '@/components/ListEmptyText';
import { PlaylistPicker } from '@/components/PlaylistPicker';
import { ROW_SEPARATOR_INSET } from '@/components/Row';
import { useRowSeparator } from '@/components/RowSeparator';
import { Snackbar, type SnackbarMessage } from '@/components/Snackbar';
import { TabMenuButton } from '@/components/TabMenuButton';
import { TabScreen } from '@/components/TabScreen';
import { useArtistImages } from '@/hooks/useArtistImages';
import { useAudioActions } from '@/hooks/useAudio';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import useMusicLocations from '@/hooks/useMusicLocation';
import { useCurrentSongUri } from '@/hooks/usePlaybackState';
import { usePreferences } from '@/hooks/usePreferences';
import { artistImageUrl } from '@/lib/artistImages';
import { artistSongs as songsForArtist } from '@/lib/artistSongs';
import { nameCollator } from '@/lib/collator';
import { LIBRARY_LIST_PROPS, fixedItemLayout } from '@/lib/listVirtualization';
import { usePlayStats } from '@/lib/playStats';
import { artistImageSource } from '@/lib/preferences';
import { queueSongs, queuedSongsMessage } from '@/lib/songQueue';
import { useTabReselect } from '@/lib/tabReselect';
import { spacing } from '@/theme';
import type { Artist } from '@/types/artists';
import { router, useIsFocused, usePathname } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { FlatList, Text, View } from 'react-native';

const MODES = ['all', 'recent', 'most'] as const;
type Mode = (typeof MODES)[number];

const MODE_LABELS: Record<Mode, string> = {
  all: 'All',
  recent: 'Recent',
  most: 'Most played',
};

const MODE_OPTIONS = MODES.map(option => MODE_LABELS[option]);

const SORT_OPTIONS = ['Name A–Z', 'Name Z–A'];

const ARTIST_ACTIONS = ['Play all next', 'Add all to queue', 'Add to playlist'];

export default function ArtistTab() {
  const isFocused = useIsFocused();
  const currentUri = useCurrentSongUri(isFocused);
  const { artists, songs, isScanning: isLibraryLoading } = useMusicLocations();
  const songCountByArtist = useMemo(() => {
    const counts = new Map<string, number>();
    for (const song of songs) {
      for (const artistId of song.artistIds) {
        counts.set(artistId, (counts.get(artistId) ?? 0) + 1);
      }
    }
    return counts;
  }, [songs]);
  const [mode, setMode] = useState<Mode>('all');
  useTabReselect('(artists)', () => setMode('all'));
  const played = usePlayStats(mode !== 'all');
  const artistPlaybackById = useMemo(() => {
    const stats = new Map<
      string,
      { lastPlayedAt: number; playCount: number }
    >();
    for (const song of songs) {
      const lastPlayedAt =
        played.lastPlayedAt[song.uri] ?? song.lastPlayedAt ?? 0;
      const playCount = song.playCount + (played.increments[song.uri] ?? 0);
      for (const artistId of song.artistIds) {
        const current = stats.get(artistId) ?? {
          lastPlayedAt: 0,
          playCount: 0,
        };
        current.lastPlayedAt = Math.max(current.lastPlayedAt, lastPlayedAt);
        current.playCount += playCount;
        stats.set(artistId, current);
      }
    }
    return stats;
  }, [songs, played]);
  const [isDescending, setIsDescending] = useState(false);
  const lists = useMemo(() => {
    const recent = artists
      .filter(
        artist => (artistPlaybackById.get(artist.id)?.lastPlayedAt ?? 0) > 0,
      )
      .sort((a, b) => {
        const byPlayedAt =
          (artistPlaybackById.get(b.id)?.lastPlayedAt ?? 0) -
          (artistPlaybackById.get(a.id)?.lastPlayedAt ?? 0);
        return byPlayedAt || nameCollator.compare(a.name, b.name);
      });
    const most = artists
      .filter(artist => (artistPlaybackById.get(artist.id)?.playCount ?? 0) > 0)
      .sort((a, b) => {
        const statsA = artistPlaybackById.get(a.id);
        const statsB = artistPlaybackById.get(b.id);
        return (
          (statsB?.playCount ?? 0) - (statsA?.playCount ?? 0) ||
          (statsB?.lastPlayedAt ?? 0) - (statsA?.lastPlayedAt ?? 0) ||
          nameCollator.compare(a.name, b.name)
        );
      });
    const all = isDescending
      ? [...artists].sort((a, b) => nameCollator.compare(b.name, a.name))
      : artists;
    return { all, recent, most };
  }, [artists, artistPlaybackById, isDescending]);
  const visibleArtists = lists[mode];
  const emptyMessage =
    mode === 'all'
      ? isLibraryLoading
        ? 'Loading artists…'
        : 'No artists found'
      : 'Nothing played yet';
  const { colors, rippleColor, dividerColor } = useMaterialTheme();
  const { preferences } = usePreferences();
  const showLastPlayed = preferences.showLastPlayedTime && mode === 'recent';
  const [visibleIds, setVisibleIds] = useState<ReadonlySet<string>>(new Set());
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 0 }).current;
  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: { item: Artist }[] }) => {
      setVisibleIds(new Set(viewableItems.map(({ item }) => item.id)));
    },
  ).current;
  const artistImages = useArtistImages(
    artists,
    artistImageSource(preferences),
    visibleIds,
  );
  const renderSeparator = useRowSeparator(dividerColor, ROW_SEPARATOR_INSET);
  const currentRoute = usePathname();
  const { queueEnqueue, queuePlayNext } = useAudioActions();
  const [actionArtist, setActionArtist] = useState<Artist | null>(null);
  const [pickerSongIds, setPickerSongIds] = useState<readonly string[] | null>(
    null,
  );
  const [snackbar, setSnackbar] = useState<SnackbarMessage | null>(null);
  const actionSongs = useMemo(
    () => (actionArtist ? songsForArtist(songs, actionArtist) : []),
    [actionArtist, songs],
  );

  const openArtistActions = (artist: Artist) => {
    if (songsForArtist(songs, artist).length === 0) return;
    setActionArtist(artist);
  };

  const runArtistAction = (index: number) => {
    const artist = actionArtist;
    setActionArtist(null);
    if (!artist) return;

    const action = ARTIST_ACTIONS[index];
    if (action === 'Play all next' || action === 'Add all to queue') {
      const position = action === 'Play all next' ? 'next' : 'end';
      const count = queueSongs(
        actionSongs,
        position,
        Boolean(currentUri),
        { queueEnqueue, queuePlayNext },
        currentRoute,
      );
      if (count > 0) {
        setSnackbar({
          id: Date.now(),
          text: queuedSongsMessage(count, position),
        });
      }
      return;
    }
    if (action === 'Add to playlist') {
      setPickerSongIds(actionSongs.map(song => song.id));
    }
  };

  const listRef = useRef<FlatList<Artist>>(null);
  const countLabel = `${mode === 'all' ? '' : `${MODE_LABELS[mode]} · `}${
    visibleArtists.length
  } ${visibleArtists.length === 1 ? 'artist' : 'artists'}`;

  return (
    <TabScreen>
      <ListCard
        titleRow={
          <View className="h-14 flex-row items-center gap-2">
            <Text
              accessibilityRole="header"
              numberOfLines={1}
              className="text-headline-medium font-bold tracking-tight text-on-surface"
            >
              Artists
            </Text>
            <View className="flex-1" />
            <TabMenuButton />
          </View>
        }
        label={countLabel}
        actions={
          <>
            <FilterDropdown
              label={MODE_LABELS[mode]}
              options={MODE_OPTIONS}
              selectedIndex={MODES.indexOf(mode)}
              onSelect={index => {
                const next = MODES[index];
                if (next) setMode(next);
              }}
              accessibilityLabel={`Filter artists, ${MODE_LABELS[mode]}`}
              icon={FILTER_ICON}
            />
            <FilterDropdown
              label={SORT_OPTIONS[isDescending ? 1 : 0] ?? ''}
              options={SORT_OPTIONS}
              selectedIndex={isDescending ? 1 : 0}
              onSelect={index => setIsDescending(index === 1)}
              accessibilityLabel={`Sort artists, ${SORT_OPTIONS[isDescending ? 1 : 0]}`}
              icon={SORT_ICON}
              disabled={mode !== 'all'}
            />
          </>
        }
      >
        {({ listMaxHeight, rowPitch, onRowLayout }) => (
          <FlatList
            ref={listRef}
            {...LIBRARY_LIST_PROPS}
            getItemLayout={fixedItemLayout(rowPitch)}
            data={visibleArtists}
            keyExtractor={artist => artist.id}
            extraData={`${mode}|${showLastPlayed}`}
            className="shrink"
            style={{ maxHeight: listMaxHeight }}
            contentContainerStyle={{ paddingBottom: spacing.sm }}
            ItemSeparatorComponent={renderSeparator}
            onViewableItemsChanged={onViewableItemsChanged}
            viewabilityConfig={viewabilityConfig}
            ListEmptyComponent={<ListEmptyText>{emptyMessage}</ListEmptyText>}
            renderItem={({ item: artist, index }) => {
              const songCount = songCountByArtist.get(artist.id) ?? 0;
              const albumCount = artist.releaseIds.length;
              const artistImage = artistImages.get(artist.id);
              const subtitle = `${albumCount} ${
                albumCount === 1 ? 'album' : 'albums'
              } · ${songCount} ${songCount === 1 ? 'song' : 'songs'}`;
              const lastPlayedAt = showLastPlayed
                ? (artistPlaybackById.get(artist.id)?.lastPlayedAt ?? 0)
                : 0;

              return (
                <ArtistRow
                  name={artist.name}
                  subtitle={subtitle}
                  artworkUri={
                    artistImage ? artistImageUrl(artistImage, 'thumb') : null
                  }
                  iconColor={colors.onSurfaceVariant}
                  rippleColor={rippleColor}
                  trailing={
                    lastPlayedAt > 0 ? (
                      <LastPlayedLabel timestamp={lastPlayedAt} />
                    ) : undefined
                  }
                  onPress={() =>
                    router.push({
                      pathname: '/artists/[id]',
                      params: { id: artist.id },
                    })
                  }
                  onLongPress={() => openArtistActions(artist)}
                  onLayout={index === 0 ? onRowLayout : undefined}
                />
              );
            }}
          />
        )}
      </ListCard>
      <ActionSheet
        visible={actionArtist !== null}
        title={actionArtist?.name}
        message={
          actionArtist
            ? `${actionArtist.releaseIds.length} ${
                actionArtist.releaseIds.length === 1 ? 'album' : 'albums'
              } · ${actionSongs.length} ${
                actionSongs.length === 1 ? 'song' : 'songs'
              }`
            : undefined
        }
        options={ARTIST_ACTIONS}
        onSelect={runArtistAction}
        onCancel={() => setActionArtist(null)}
      />
      <PlaylistPicker
        visible={pickerSongIds !== null}
        songIds={pickerSongIds}
        onClose={() => setPickerSongIds(null)}
        onResult={text => setSnackbar({ id: Date.now(), text })}
      />
      <Snackbar message={snackbar} onDismiss={() => setSnackbar(null)} />
    </TabScreen>
  );
}
