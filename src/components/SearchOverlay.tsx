import { router, usePathname } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useMemo, useRef, useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  Text,
  TextInput,
  type TextInputInstance,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  createQueueFromSongList,
  getSongDisplayInfo,
} from '@/audio/trackHelpers';
import { ActionSheet } from '@/components/ActionSheet';
import { ArtistRow } from '@/components/ArtistRow';
import { EmptyState } from '@/components/EmptyState';
import { ROW_SEPARATOR_INSET, Row } from '@/components/Row';
import { useRowSeparator } from '@/components/RowSeparator';
import { Snackbar, type SnackbarMessage } from '@/components/Snackbar';
import { SongRow } from '@/components/SongRow';
import { useArtistImages } from '@/hooks/useArtistImages';
import { useAudioActions } from '@/hooks/useAudio';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import useMusicLocations from '@/hooks/useMusicLocation';
import { type PlaylistSummary, usePlaylists } from '@/hooks/usePlaylists';
import { usePreferences } from '@/hooks/usePreferences';
import { setAlbumFilter } from '@/lib/albumFilter';
import { artistImageUrl } from '@/lib/artistImages';
import { usePlayStats } from '@/lib/playStats';
import { artistImageSource } from '@/lib/preferences';
import {
  DENSE_ROW_HEIGHT,
  DENSE_ROW_SINGLE_LINE_HEIGHT,
  fixedItemLayout,
  LIBRARY_LIST_PROPS,
  LIBRARY_SEPARATOR_HEIGHT,
} from '@/lib/listVirtualization';
import { foldForSearch, scoreSearchMatch } from '@/lib/search';
import type { Artist } from '@/types/artists';
import type { ReleaseSummary } from '@/types/releases';
import type { Song } from '@/types/songs';

const TWO_LINE_ITEM_LAYOUT = fixedItemLayout(
  DENSE_ROW_HEIGHT + LIBRARY_SEPARATOR_HEIGHT,
);
const SINGLE_LINE_ITEM_LAYOUT = fixedItemLayout(
  DENSE_ROW_SINGLE_LINE_HEIGHT + LIBRARY_SEPARATOR_HEIGHT,
);

type SearchScope = 'songs' | 'artists' | 'albums' | 'playlists';

const SCOPES: { value: SearchScope; label: string }[] = [
  { value: 'artists', label: 'Artists' },
  { value: 'songs', label: 'Songs' },
  { value: 'albums', label: 'Albums' },
  { value: 'playlists', label: 'Playlists' },
];

const SCOPE_SWITCH_ORDER: readonly SearchScope[] = [
  'songs',
  'artists',
  'albums',
  'playlists',
];

const SCOPE_META: Record<
  SearchScope,
  { label: string; icon: SymbolViewProps['name'] }
> = {
  songs: {
    label: 'Songs',
    icon: { ios: 'music.note', android: 'music_note', web: 'music_note' },
  },
  artists: {
    label: 'Artists',
    icon: { ios: 'music.mic', android: 'person', web: 'person' },
  },
  albums: {
    label: 'Albums',
    icon: { ios: 'square.stack', android: 'album', web: 'album' },
  },
  playlists: {
    label: 'Playlists',
    icon: {
      ios: 'music.note.list',
      android: 'queue_music',
      web: 'queue_music',
    },
  },
};

const SEARCH_ICON = {
  ios: 'magnifyingglass',
  android: 'search',
  web: 'search',
} as const;

const SONG_ACTIONS = ['Add to playlist', 'Enqueue', 'Play Next'];

type SearchOverlayProps = {
  initialScope: SearchScope;
  onClose: () => void;
  onAddToPlaylist: (songId: string) => void;
};

export function SearchOverlay({
  initialScope,
  onClose,
  onAddToPlaylist,
}: SearchOverlayProps) {
  const { songs, artists, releases, releaseById, artistNameById } =
    useMusicLocations();
  const playlists = usePlaylists();
  const { playTrack, queueEnqueue, queuePlayNext } = useAudioActions();
  const [actionSong, setActionSong] = useState<Song | null>(null);
  const [snackbar, setSnackbar] = useState<SnackbarMessage | null>(null);
  const currentRoute = usePathname();
  const {
    colors,
    vars: themeVars,
    rippleColor,
    dividerColor,
  } = useMaterialTheme();
  const renderSeparator = useRowSeparator(dividerColor, ROW_SEPARATOR_INSET);
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<SearchScope>(initialScope);
  const searchInputRef = useRef<TextInputInstance>(null);
  const played = usePlayStats();

  const normalized = foldForSearch(query.trim());

  // Search has its own order: favorites first, independent of the Songs tab's sort.
  const songPlayCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const song of songs) {
      counts.set(song.uri, song.playCount + (played.increments[song.uri] ?? 0));
    }
    return counts;
  }, [songs, played.increments]);

  const albumPlayCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const song of songs) {
      counts.set(
        song.releaseId,
        (counts.get(song.releaseId) ?? 0) + (songPlayCounts.get(song.uri) ?? 0),
      );
    }
    return counts;
  }, [songs, songPlayCounts]);

  const artistPlayCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const song of songs) {
      const songCount = songPlayCounts.get(song.uri) ?? 0;
      for (const artistId of song.artistIds) {
        counts.set(artistId, (counts.get(artistId) ?? 0) + songCount);
      }
    }
    return counts;
  }, [songs, songPlayCounts]);

  const songResults = useMemo(() => {
    if (!normalized) return [];
    return songs
      .flatMap(song => {
        const { artist } = getSongDisplayInfo(song, artistNameById);
        const titleScore = scoreSearchMatch(
          normalized,
          foldForSearch(song.title),
        );
        const artistScore = scoreSearchMatch(normalized, foldForSearch(artist));
        const score =
          titleScore === null
            ? artistScore
            : artistScore === null
              ? titleScore
              : Math.min(titleScore, artistScore);
        return score === null ? [] : [{ song, score }];
      })
      .sort(
        (a, b) =>
          a.score - b.score ||
          (songPlayCounts.get(b.song.uri) ?? 0) -
            (songPlayCounts.get(a.song.uri) ?? 0),
      )
      .map(entry => entry.song);
  }, [songs, artistNameById, normalized, songPlayCounts]);

  const artistResults = useMemo(() => {
    if (!normalized) return [];
    return artists
      .flatMap(artist => {
        const score = scoreSearchMatch(normalized, foldForSearch(artist.name));
        return score === null ? [] : [{ artist, score }];
      })
      .sort(
        (a, b) =>
          a.score - b.score ||
          (artistPlayCounts.get(b.artist.id) ?? 0) -
            (artistPlayCounts.get(a.artist.id) ?? 0),
      )
      .map(entry => entry.artist);
  }, [artists, normalized, artistPlayCounts]);

  const albumResults = useMemo(() => {
    if (!normalized) return [];
    return releases
      .flatMap(release => {
        const score = scoreSearchMatch(
          normalized,
          foldForSearch(release.title),
        );
        return score === null ? [] : [{ release, score }];
      })
      .sort(
        (a, b) =>
          a.score - b.score ||
          (albumPlayCounts.get(b.release.id) ?? 0) -
            (albumPlayCounts.get(a.release.id) ?? 0),
      )
      .map(entry => entry.release);
  }, [releases, normalized, albumPlayCounts]);

  const playlistResults = useMemo(() => {
    if (!normalized) return [];
    return playlists
      .flatMap(playlist => {
        const score = scoreSearchMatch(
          normalized,
          foldForSearch(playlist.title),
        );
        return score === null ? [] : [{ playlist, score }];
      })
      .sort((a, b) => a.score - b.score)
      .map(entry => entry.playlist);
  }, [playlists, normalized]);

  const { preferences } = usePreferences();
  const [visibleArtistIds, setVisibleArtistIds] = useState<ReadonlySet<string>>(
    new Set(),
  );
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 0 }).current;
  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: { item: Artist }[] }) => {
      setVisibleArtistIds(new Set(viewableItems.map(({ item }) => item.id)));
    },
  ).current;
  // Only rows on screen ask MusicBrainz for a photo.
  const artistImages = useArtistImages(
    scope === 'artists' ? artistResults : [],
    artistImageSource(preferences),
    visibleArtistIds,
  );

  const closeAnd = (action: () => void) => {
    onClose();
    action();
  };

  const actionInfo = useMemo(() => {
    if (!actionSong) return null;
    const { title, artist } = getSongDisplayInfo(actionSong, artistNameById);
    const releaseTitle = releaseById.get(actionSong.releaseId)?.title ?? null;
    return {
      title,
      message: [
        artist || 'Unknown Artist',
        releaseTitle !== title ? releaseTitle : null,
      ]
        .filter(Boolean)
        .join(' · '),
    };
  }, [actionSong, artistNameById, releaseById]);

  const handleSongAction = (index: number) => {
    const song = actionSong;
    setActionSong(null);
    if (!song) return;
    const { title } = getSongDisplayInfo(song, artistNameById);

    switch (SONG_ACTIONS[index]) {
      case 'Add to playlist':
        closeAnd(() => onAddToPlaylist(song.id));
        break;
      case 'Enqueue':
        queueEnqueue(song.uri, currentRoute);
        setSnackbar({ id: Date.now(), text: `${title} queued` });
        break;
      case 'Play Next':
        queuePlayNext(song.uri, currentRoute);
        setSnackbar({ id: Date.now(), text: `${title} will play next` });
        break;
    }
  };

  const emptyTitle = normalized ? 'No results' : 'Search your library';
  const emptyDescription = normalized
    ? `Nothing matches “${query.trim()}”`
    : 'Find songs, artists, albums and playlists';

  const scopeCounts: Record<SearchScope, number> = {
    songs: songResults.length,
    artists: artistResults.length,
    albums: albumResults.length,
    playlists: playlistResults.length,
  };
  const otherScopes = SCOPE_SWITCH_ORDER.filter(
    candidate => candidate !== scope && scopeCounts[candidate] > 0,
  );
  const scopeSwitchAction =
    otherScopes.length > 0 ? (
      <View className="flex-row flex-wrap justify-center gap-2">
        {otherScopes.map(candidate => {
          const count = scopeCounts[candidate];
          const meta = SCOPE_META[candidate];
          return (
            <View key={candidate} className="overflow-hidden rounded-md3-full">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Switch to ${meta.label}, ${count} ${
                  count === 1 ? 'result' : 'results'
                }`}
                onPress={() => setScope(candidate)}
                android_ripple={{ color: rippleColor, borderless: true }}
                style={({ pressed }) =>
                  pressed ? { opacity: 0.7 } : undefined
                }
                className="min-h-12 flex-row items-center justify-center gap-2 rounded-md3-full bg-primary-container px-5"
              >
                <SymbolView
                  name={meta.icon}
                  size={18}
                  tintColor={colors.onPrimaryContainer}
                />
                <Text className="text-label-large font-semibold text-on-primary-container">
                  {meta.label} · {count}
                </Text>
              </Pressable>
            </View>
          );
        })}
      </View>
    ) : undefined;

  return (
    <>
      <Modal
        visible
        animationType="slide"
        onRequestClose={onClose}
        onShow={() => {
          setTimeout(() => searchInputRef.current?.focus(), 100);
        }}
      >
        <View style={[themeVars, { flex: 1 }]}>
          <SafeAreaView
            edges={['top', 'bottom']}
            className="flex-1 bg-background"
          >
            <KeyboardAvoidingView
              behavior={Platform.OS === 'ios' ? 'padding' : undefined}
              className="flex-1"
            >
              <View className="flex-row items-center gap-2 px-4 py-3">
                <View className="min-h-12 flex-1 flex-row items-center gap-2 rounded-md3-full bg-surface-container px-4">
                  <SymbolView
                    name={SEARCH_ICON}
                    size={24}
                    tintColor={colors.onSurfaceVariant}
                  />
                  <TextInput
                    ref={searchInputRef}
                    showSoftInputOnFocus
                    accessibilityLabel="Search library"
                    value={query}
                    onChangeText={setQuery}
                    placeholder="Search"
                    placeholderTextColor={colors.onSurfaceVariant}
                    selectionColor={colors.primary}
                    returnKeyType="search"
                    className="flex-1 py-2 text-body-large text-on-surface"
                  />
                  {query ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Clear search"
                      onPress={() => setQuery('')}
                      hitSlop={8}
                      style={({ pressed }) =>
                        pressed ? { opacity: 0.7 } : undefined
                      }
                      className="h-8 w-8 items-center justify-center rounded-md3-full"
                    >
                      <SymbolView
                        name={{
                          ios: 'xmark.circle.fill',
                          android: 'close',
                          web: 'close',
                        }}
                        size={20}
                        tintColor={colors.onSurfaceVariant}
                      />
                    </Pressable>
                  ) : null}
                </View>
                <View className="h-12 w-12 overflow-hidden rounded-md3-full">
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Close search"
                    onPress={onClose}
                    android_ripple={{ color: rippleColor, borderless: true }}
                    style={({ pressed }) =>
                      pressed ? { opacity: 0.7 } : undefined
                    }
                    className="h-full w-full items-center justify-center"
                  >
                    <SymbolView
                      name={{ ios: 'xmark', android: 'close', web: 'close' }}
                      size={24}
                      tintColor={colors.onSurface}
                    />
                  </Pressable>
                </View>
              </View>

              <View className="mx-4 mb-2 flex-row gap-1 rounded-md3-full bg-surface-container p-1">
                {SCOPES.map(option => {
                  const selected = scope === option.value;
                  return (
                    <View
                      key={option.value}
                      className="flex-1 overflow-hidden rounded-md3-full"
                    >
                      <Pressable
                        accessibilityRole="tab"
                        accessibilityState={{ selected }}
                        onPress={() => setScope(option.value)}
                        android_ripple={{
                          color: rippleColor,
                          borderless: true,
                        }}
                        style={({ pressed }) =>
                          pressed ? { opacity: 0.7 } : undefined
                        }
                        className={`h-11 items-center justify-center rounded-md3-full ${
                          selected ? 'bg-primary-container' : ''
                        }`}
                      >
                        <Text
                          numberOfLines={1}
                          className={`text-body-medium font-medium ${
                            selected
                              ? 'text-on-primary-container'
                              : 'text-on-surface-variant'
                          }`}
                        >
                          {option.label}
                        </Text>
                      </Pressable>
                    </View>
                  );
                })}
              </View>

              {scope === 'songs' ? (
                <FlatList<Song>
                  key="songs"
                  {...LIBRARY_LIST_PROPS}
                  getItemLayout={TWO_LINE_ITEM_LAYOUT}
                  data={songResults}
                  keyExtractor={song => song.uri}
                  keyboardShouldPersistTaps="handled"
                  contentContainerClassName="py-2"
                  ItemSeparatorComponent={renderSeparator}
                  ListHeaderComponent={
                    songResults.length > 0 ? (
                      <View className="flex-row items-center py-1 pl-4 pr-1">
                        <Text className="flex-1 text-body-medium text-on-surface-variant">
                          {songResults.length}{' '}
                          {songResults.length === 1 ? 'song' : 'songs'}
                        </Text>
                        <View className="overflow-hidden rounded-md3-full">
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Shuffle all, ${songResults.length} songs`}
                            onPress={() => {
                              const firstSong = songResults[0];
                              if (!firstSong) return;
                              void playTrack(
                                firstSong.uri,
                                {
                                  currentRoute,
                                  label: 'Search results',
                                  queue: createQueueFromSongList(
                                    songResults,
                                    firstSong.uri,
                                  ),
                                },
                                { shuffle: true },
                              );
                            }}
                            android_ripple={{
                              color: rippleColor,
                              borderless: true,
                            }}
                            style={({ pressed }) =>
                              pressed ? { opacity: 0.7 } : undefined
                            }
                            className="h-12 w-12 items-center justify-center"
                          >
                            <SymbolView
                              name={{
                                ios: 'shuffle',
                                android: 'shuffle',
                                web: 'shuffle',
                              }}
                              size={24}
                              tintColor={colors.onSurfaceVariant}
                            />
                          </Pressable>
                        </View>
                        <View className="overflow-hidden rounded-md3-full">
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Play all, ${songResults.length} songs`}
                            onPress={() => {
                              const firstSong = songResults[0];
                              if (!firstSong) return;
                              void playTrack(firstSong.uri, {
                                currentRoute,
                                label: 'Search results',
                                queue: createQueueFromSongList(
                                  songResults,
                                  firstSong.uri,
                                ),
                              });
                            }}
                            android_ripple={{
                              color: rippleColor,
                              borderless: true,
                            }}
                            style={({ pressed }) =>
                              pressed ? { opacity: 0.7 } : undefined
                            }
                            className="h-12 w-12 items-center justify-center"
                          >
                            <SymbolView
                              name={{
                                ios: 'play.fill',
                                android: 'play_arrow',
                                web: 'play_arrow',
                              }}
                              size={24}
                              tintColor={colors.onSurfaceVariant}
                            />
                          </Pressable>
                        </View>
                      </View>
                    ) : undefined
                  }
                  ListEmptyComponent={
                    <EmptyState
                      title={emptyTitle}
                      description={emptyDescription}
                      icon={SEARCH_ICON}
                      action={scopeSwitchAction}
                    />
                  }
                  renderItem={({ item: song }) => {
                    const release = releaseById.get(song.releaseId);
                    const { title, artist } = getSongDisplayInfo(
                      song,
                      artistNameById,
                    );
                    const albumTitle =
                      release && release.title !== song.title
                        ? release.title
                        : null;
                    const subtitle = [artist || 'Unknown Artist', albumTitle]
                      .filter(Boolean)
                      .join(' · ');

                    return (
                      <SongRow
                        title={title}
                        subtitle={subtitle}
                        artworkUri={release?.artworkUri ?? null}
                        durationSeconds={song.duration}
                        iconColor={colors.onSurfaceVariant}
                        rippleColor={rippleColor}
                        onPress={() =>
                          void playTrack(song.uri, {
                            currentRoute,
                            label: 'Search results',
                            queue: createQueueFromSongList(
                              songResults,
                              song.uri,
                            ),
                          })
                        }
                        onLongPress={() => setActionSong(song)}
                      />
                    );
                  }}
                />
              ) : scope === 'artists' ? (
                <FlatList<Artist>
                  key="artists"
                  {...LIBRARY_LIST_PROPS}
                  getItemLayout={SINGLE_LINE_ITEM_LAYOUT}
                  data={artistResults}
                  keyExtractor={artist => artist.id}
                  keyboardShouldPersistTaps="handled"
                  contentContainerClassName="py-2"
                  ItemSeparatorComponent={renderSeparator}
                  onViewableItemsChanged={onViewableItemsChanged}
                  viewabilityConfig={viewabilityConfig}
                  ListEmptyComponent={
                    <EmptyState
                      title={emptyTitle}
                      description={emptyDescription}
                      icon={SEARCH_ICON}
                      action={scopeSwitchAction}
                    />
                  }
                  renderItem={({ item: artist }) => {
                    const artistImage = artistImages.get(artist.id);
                    return (
                      <ArtistRow
                        name={artist.name}
                        artworkUri={
                          artistImage
                            ? artistImageUrl(artistImage, 'thumb')
                            : null
                        }
                        iconColor={colors.onSurfaceVariant}
                        rippleColor={rippleColor}
                        onPress={() =>
                          closeAnd(() =>
                            router.push({
                              pathname: '/artists/[id]',
                              params: { id: artist.id },
                            }),
                          )
                        }
                      />
                    );
                  }}
                />
              ) : scope === 'albums' ? (
                <FlatList<ReleaseSummary>
                  key="albums"
                  {...LIBRARY_LIST_PROPS}
                  getItemLayout={SINGLE_LINE_ITEM_LAYOUT}
                  data={albumResults}
                  keyExtractor={release => release.id}
                  keyboardShouldPersistTaps="handled"
                  contentContainerClassName="py-2"
                  ItemSeparatorComponent={renderSeparator}
                  ListEmptyComponent={
                    <EmptyState
                      title={emptyTitle}
                      description={emptyDescription}
                      icon={SEARCH_ICON}
                      action={scopeSwitchAction}
                    />
                  }
                  renderItem={({ item: release }) => (
                    <Row
                      dense
                      title={release.title}
                      artworkUri={release.artworkUri}
                      icon={{
                        ios: 'square.stack',
                        android: 'album',
                        web: 'album',
                      }}
                      iconColor={colors.onSurfaceVariant}
                      rippleColor={rippleColor}
                      showChevron
                      onPress={() =>
                        closeAnd(() => {
                          setAlbumFilter(release.id);
                          router.navigate('/songs');
                        })
                      }
                    />
                  )}
                />
              ) : (
                <FlatList<PlaylistSummary>
                  key="playlists"
                  {...LIBRARY_LIST_PROPS}
                  getItemLayout={TWO_LINE_ITEM_LAYOUT}
                  data={playlistResults}
                  keyExtractor={playlist => playlist.id}
                  keyboardShouldPersistTaps="handled"
                  contentContainerClassName="py-2"
                  ItemSeparatorComponent={renderSeparator}
                  ListEmptyComponent={
                    <EmptyState
                      title={emptyTitle}
                      description={emptyDescription}
                      icon={SEARCH_ICON}
                      action={scopeSwitchAction}
                    />
                  }
                  renderItem={({ item: playlist }) => (
                    <Row
                      dense
                      title={playlist.title}
                      subtitle={`${playlist.songCount} ${
                        playlist.songCount === 1 ? 'song' : 'songs'
                      }`}
                      icon={{
                        ios: 'music.note.list',
                        android: 'queue_music',
                        web: 'queue_music',
                      }}
                      iconColor={colors.onSurfaceVariant}
                      rippleColor={rippleColor}
                      showChevron
                      onPress={() =>
                        closeAnd(() =>
                          router.push({
                            pathname: '/playlists/[id]',
                            params: { id: playlist.id },
                          } as never),
                        )
                      }
                    />
                  )}
                />
              )}
            </KeyboardAvoidingView>
            <Snackbar message={snackbar} onDismiss={() => setSnackbar(null)} />
          </SafeAreaView>
        </View>
      </Modal>
      <ActionSheet
        visible={actionSong !== null}
        title={actionInfo?.title}
        message={actionInfo?.message}
        options={SONG_ACTIONS}
        onSelect={handleSongAction}
        onCancel={() => setActionSong(null)}
      />
    </>
  );
}
