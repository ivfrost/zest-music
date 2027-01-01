import {
  createQueueFromSongList,
  getSongDisplayInfo,
} from '@/audio/trackHelpers';
import { ActionSheet } from '@/components/ActionSheet';
import { ArtistRow } from '@/components/ArtistRow';
import { EmptyState } from '@/components/EmptyState';
import { IconButton } from '@/components/IconButton';
import { LyricMatches } from '@/components/LyricMatches';
import { PlayButton } from '@/components/PlayButton';
import { PressableScale } from '@/components/PressableScale';
import { ROW_SEPARATOR_INSET, Row } from '@/components/Row';
import RowSeparator, { useRowSeparator } from '@/components/RowSeparator';
import { SegmentedControl } from '@/components/SegmentedControl';
import { Snackbar, type SnackbarMessage } from '@/components/Snackbar';
import { SongRow } from '@/components/SongRow';
import { useArtistImages } from '@/hooks/useArtistImages';
import { useAudioActions } from '@/hooks/useAudio';
import { useLyricSearch } from '@/hooks/useLyricSearch';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import useMusicLocations from '@/hooks/useMusicLocation';
import { useCurrentSongUri } from '@/hooks/usePlaybackState';
import { type PlaylistSummary, usePlaylists } from '@/hooks/usePlaylists';
import { usePreferences } from '@/hooks/usePreferences';
import { useSimilarQueue } from '@/hooks/useSimilarQueue';
import { setAlbumFilter } from '@/lib/albumFilter';
import { artistImageUrl } from '@/lib/artistImages';
import { openExternalSearch } from '@/lib/externalSearch';
import {
  DENSE_ROW_HEIGHT,
  DENSE_ROW_SINGLE_LINE_HEIGHT,
  LIBRARY_LIST_PROPS,
  LIBRARY_SEPARATOR_HEIGHT,
  fixedItemLayout,
} from '@/lib/listVirtualization';
import { getLyricsDatabase } from '@/lib/lyrics/database';
import { usePlayStats } from '@/lib/playStats';
import { artistImageSource } from '@/lib/preferences';
import { foldForSearch, scoreSearchMatch } from '@/lib/search';
import { useEnglishTitles } from '@/lib/titles/service';
import { translatedNames } from '@/lib/translation/translate';
import type { Artist } from '@/types/artists';
import type { ReleaseSummary } from '@/types/releases';
import type { Song } from '@/types/songs';
import { router, usePathname } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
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

/** One list for every render: the photo loader restarts when it changes. */
const NO_ARTISTS: Artist[] = [];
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

const OPEN_EXTERNAL_ICON = {
  ios: 'arrow.up.right.square',
  android: 'open_in_new',
  web: 'open_in_new',
} as const;

const SONG_ACTIONS = [
  'Add to playlist',
  'Enqueue',
  'Play Next',
  'Play similar songs',
];

type SearchOverlayProps = {
  initialScope: SearchScope;
  onClose: () => void;
  onAddToPlaylist: (songId: string) => void;
};

/** The best match among all the names a thing goes by. */
function bestScore(query: string, ...names: (string | undefined)[]) {
  const scores = names
    .flatMap(name => name?.split('\n') ?? [])
    .map(name => scoreSearchMatch(query, foldForSearch(name)))
    .filter(score => score !== null);
  return scores.length ? Math.min(...scores) : null;
}

export function SearchOverlay({
  initialScope,
  onClose,
  onAddToPlaylist,
}: SearchOverlayProps) {
  const { songs, artists, releases, releaseById, artistNameById } =
    useMusicLocations();
  const playlists = usePlaylists();
  const songArtworkById = useMemo(
    () =>
      new Map(
        songs.map(song => [
          song.id,
          releaseById.get(song.releaseId)?.artworkUri ?? null,
        ]),
      ),
    [songs, releaseById],
  );
  const { playTrack, queueEnqueue, queuePlayNext } = useAudioActions();
  const currentUri = useCurrentSongUri();
  const { playSimilar } = useSimilarQueue();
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
  const englishTitles = useEnglishTitles();
  const [translated, setTranslated] = useState<ReadonlyMap<string, string>>(
    new Map(),
  );
  const searching = query.trim().length > 0;
  // Read when a search starts: translations are made elsewhere, in the player.
  useEffect(() => {
    if (!searching) return;
    let cancelled = false;
    getLyricsDatabase()
      .then(translatedNames)
      .then(names => {
        if (!cancelled) setTranslated(names);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [searching]);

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
        const english = englishTitles.get(song.identityKey || song.uri);
        const englishScore = english
          ? scoreSearchMatch(normalized, foldForSearch(english))
          : null;
        const otherScores = [
          translated.get(song.uri),
          ...song.artistIds.map(id => englishTitles.get(`artist:${id}:en`)),
        ].map(name => bestScore(normalized, name));
        const scores = [
          titleScore,
          artistScore,
          englishScore,
          ...otherScores,
        ].filter(value => value !== null);
        return scores.length ? [{ song, score: Math.min(...scores) }] : [];
      })
      .sort(
        (a, b) =>
          a.score - b.score ||
          (songPlayCounts.get(b.song.uri) ?? 0) -
            (songPlayCounts.get(a.song.uri) ?? 0),
      )
      .map(entry => entry.song);
  }, [
    songs,
    artistNameById,
    normalized,
    songPlayCounts,
    englishTitles,
    translated,
  ]);

  const lyricMatches = useLyricSearch(query, songResults);

  const artistResults = useMemo(() => {
    if (!normalized) return [];
    return artists
      .flatMap(artist => {
        const score = bestScore(
          normalized,
          artist.name,
          englishTitles.get(`artist:${artist.id}:en`),
        );
        return score === null ? [] : [{ artist, score }];
      })
      .sort(
        (a, b) =>
          a.score - b.score ||
          (artistPlayCounts.get(b.artist.id) ?? 0) -
            (artistPlayCounts.get(a.artist.id) ?? 0),
      )
      .map(entry => entry.artist);
  }, [artists, normalized, artistPlayCounts, englishTitles]);

  const albumResults = useMemo(() => {
    if (!normalized) return [];
    return releases
      .flatMap(release => {
        const score = bestScore(
          normalized,
          release.title,
          englishTitles.get(`album:${release.id}`),
          translated.get(`album:${release.id}`),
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
  }, [releases, normalized, albumPlayCounts, englishTitles, translated]);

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
    scope === 'artists' ? artistResults : NO_ARTISTS,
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
      case 'Play similar songs':
        void playSimilar(song.uri).then(result => {
          if (result.kind === 'none') {
            setSnackbar({ id: Date.now(), text: 'No similar songs found' });
          }
        });
        break;
    }
  };

  const emptyTitle = normalized ? 'No results' : 'Search your library';
  const emptyDescription = normalized
    ? `Nothing matches “${query.trim()}”`
    : 'Find songs, artists, albums and playlists';

  const scopeCounts: Record<SearchScope, number> = {
    songs: songResults.length + lyricMatches.length,
    artists: artistResults.length,
    albums: albumResults.length,
    playlists: playlistResults.length,
  };
  const otherScopes = SCOPE_SWITCH_ORDER.filter(
    candidate => candidate !== scope && scopeCounts[candidate] > 0,
  );
  const scopeSwitchAction =
    otherScopes.length > 0 ? (
      <View
        className="flex-row flex-wrap justify-center"
        style={{
          rowGap: 8,
          columnGap: 8,
          paddingVertical: 4,
          marginVertical: -4,
        }}
      >
        {otherScopes.map(candidate => {
          const count = scopeCounts[candidate];
          const meta = SCOPE_META[candidate];
          return (
            <PressableScale
              key={candidate}
              accessibilityRole="button"
              accessibilityLabel={`Switch to ${meta.label}, ${count} ${
                count === 1 ? 'result' : 'results'
              }`}
              onPress={() => setScope(candidate)}
              android_ripple={{ color: rippleColor }}
              hitSlop={{ top: 4, bottom: 4 }}
              className="flex-row items-center justify-center rounded-md3-full bg-surface-container-high"
              style={{
                minHeight: 40,
                paddingHorizontal: 16,
                columnGap: 8,
              }}
            >
              <SymbolView
                name={meta.icon}
                size={18}
                tintColor={colors.onSurfaceVariant}
              />
              <Text className="text-label-large font-medium text-on-surface">
                {meta.label} · {count}
              </Text>
            </PressableScale>
          );
        })}
      </View>
    ) : undefined;

  const trimmedQuery = query.trim();
  const youtubeAction = normalized ? (
    <View style={{ paddingVertical: 4, marginVertical: -4 }}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`Search YouTube for ${trimmedQuery}`}
        accessibilityHint="Opens a YouTube search outside the app"
        onPress={() => void openExternalSearch(trimmedQuery)}
        android_ripple={{ color: rippleColor }}
        hitSlop={{ top: 4, bottom: 4 }}
        className="flex-row items-center justify-center rounded-md3-full bg-surface-container-high"
        style={{ minHeight: 40, paddingHorizontal: 16, columnGap: 8 }}
      >
        <SymbolView
          name={OPEN_EXTERNAL_ICON}
          size={18}
          tintColor={colors.onSurfaceVariant}
        />
        <Text
          numberOfLines={2}
          style={{ flexShrink: 1 }}
          className="text-label-large font-medium text-on-surface"
        >
          Search YouTube for “{trimmedQuery}”
        </Text>
      </PressableScale>
    </View>
  ) : null;

  const emptyStateAction =
    scopeSwitchAction || youtubeAction ? (
      <View className="items-center" style={{ rowGap: 12 }}>
        {scopeSwitchAction}
        {youtubeAction}
      </View>
    ) : undefined;

  const activeResultCount =
    scope === 'songs'
      ? songResults.length + lyricMatches.length
      : scope === 'artists'
        ? artistResults.length
        : scope === 'albums'
          ? albumResults.length
          : playlistResults.length;
  const youtubeFooter =
    normalized && activeResultCount > 0 && youtubeAction ? (
      <View className="items-center px-4 pb-6 pt-4">{youtubeAction}</View>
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
              <View className="h-12 flex-row items-center px-4">
                <IconButton
                  icon={{
                    ios: 'chevron.down',
                    android: 'keyboard_arrow_down',
                    web: 'keyboard_arrow_down',
                  }}
                  accessibilityLabel="Close search"
                  accessibilityHint="Closing search returns to your library"
                  onPress={onClose}
                />
              </View>
              <View className="flex-row items-center px-4 pb-3">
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
                    placeholder={
                      scope === 'songs' ? 'Songs or lyrics' : 'Search'
                    }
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
              </View>

              <View className="mx-4 mb-2">
                <SegmentedControl
                  options={SCOPES}
                  value={scope}
                  onChange={setScope}
                  role="tab"
                  accessibilityLabel="Search scope"
                />
              </View>

              {scope === 'songs' ? (
                <FlatList<Song>
                  key="songs"
                  {...LIBRARY_LIST_PROPS}
                  getItemLayout={TWO_LINE_ITEM_LAYOUT}
                  data={songResults}
                  extraData={currentUri}
                  keyExtractor={song => song.uri}
                  keyboardShouldPersistTaps="handled"
                  contentContainerClassName="py-2"
                  ListHeaderComponent={
                    songResults.length > 0 ? (
                      <View className="flex-row items-center py-1 pl-4 pr-2">
                        <Text className="flex-1 text-label-large font-medium text-on-surface-variant">
                          {songResults.length}{' '}
                          {songResults.length === 1 ? 'song' : 'songs'}
                        </Text>
                        <IconButton
                          icon={{
                            ios: 'shuffle',
                            android: 'shuffle',
                            web: 'shuffle',
                          }}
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
                          size={40}
                          iconSize={20}
                        />
                        <PlayButton
                          variant="circle"
                          tone="flat"
                          size={40}
                          iconSize={22}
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
                        />
                      </View>
                    ) : undefined
                  }
                  ListFooterComponent={
                    <>
                      <LyricMatches
                        matches={lyricMatches}
                        describe={song => ({
                          ...getSongDisplayInfo(song, artistNameById),
                          artworkUri: songArtworkById.get(song.id) ?? null,
                        })}
                        currentUri={currentUri}
                        iconColor={colors.onSurfaceVariant}
                        rippleColor={rippleColor}
                        onPress={match =>
                          void playTrack(
                            match.uri,
                            {
                              currentRoute,
                              label: 'Search results',
                              queue: createQueueFromSongList(
                                lyricMatches.map(item => item.song),
                                match.uri,
                              ),
                            },
                            {
                              startAtSeconds: match.timeSeconds ?? undefined,
                            },
                          )
                        }
                        onLongPress={setActionSong}
                      />
                      {youtubeFooter}
                    </>
                  }
                  ListEmptyComponent={
                    lyricMatches.length > 0 ? undefined : (
                      <EmptyState
                        title={emptyTitle}
                        description={emptyDescription}
                        icon={SEARCH_ICON}
                        action={emptyStateAction}
                      />
                    )
                  }
                  renderItem={({ item: song, index }) => {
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
                    const isCurrent = currentUri === song.uri;
                    const nextIsCurrent =
                      currentUri != null &&
                      songResults[index + 1]?.uri === currentUri;
                    const showSeparator =
                      index < songResults.length - 1 &&
                      !isCurrent &&
                      !nextIsCurrent;

                    return (
                      <Fragment>
                        <SongRow
                          title={title}
                          subtitle={subtitle}
                          artworkUri={release?.artworkUri ?? null}
                          durationSeconds={song.duration}
                          highlighted={isCurrent}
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
                        {showSeparator ? (
                          <RowSeparator
                            dividerColor={dividerColor}
                            insetStart={ROW_SEPARATOR_INSET}
                          />
                        ) : null}
                      </Fragment>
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
                  ListFooterComponent={youtubeFooter}
                  ListEmptyComponent={
                    <EmptyState
                      title={emptyTitle}
                      description={emptyDescription}
                      icon={SEARCH_ICON}
                      action={emptyStateAction}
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
                  ListFooterComponent={youtubeFooter}
                  ListEmptyComponent={
                    <EmptyState
                      title={emptyTitle}
                      description={emptyDescription}
                      icon={SEARCH_ICON}
                      action={emptyStateAction}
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
                  ListFooterComponent={youtubeFooter}
                  ListEmptyComponent={
                    <EmptyState
                      title={emptyTitle}
                      description={emptyDescription}
                      icon={SEARCH_ICON}
                      action={emptyStateAction}
                    />
                  }
                  renderItem={({ item: playlist }) => (
                    <Row
                      dense
                      title={playlist.title}
                      subtitle={`${playlist.songCount} ${
                        playlist.songCount === 1 ? 'song' : 'songs'
                      }`}
                      artworkUri={
                        playlist.coverArtworkSongId
                          ? (songArtworkById.get(playlist.coverArtworkSongId) ??
                            null)
                          : null
                      }
                      coverIcon={
                        songArtworkById.get(playlist.coverArtworkSongId ?? '')
                          ? playlist.coverIcon
                          : (playlist.coverFallback?.icon ?? playlist.coverIcon)
                      }
                      coverColor={
                        playlist.coverFallback?.color ?? playlist.coverColor
                      }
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
