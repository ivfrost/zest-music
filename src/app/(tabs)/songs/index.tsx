import { useIsFocused, usePathname } from 'expo-router';
import {
  type ComponentProps,
  Fragment,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  FlatList,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Text,
  View,
} from 'react-native';

import {
  createQueueFromSongList,
  getSongDisplayInfo,
} from '@/audio/trackHelpers';
import { ActionSheet } from '@/components/ActionSheet';
import { FilterChip } from '@/components/FilterChip';
import {
  FILTER_ICON,
  FilterDropdown,
  SORT_ICON,
} from '@/components/FilterDropdown';
import { IconButton } from '@/components/IconButton';
import { ListCard } from '@/components/ListCard';
import { ListEmptyText } from '@/components/ListEmptyText';
import { PlayButton } from '@/components/PlayButton';
import { PlaylistPicker } from '@/components/PlaylistPicker';
import { ROW_SEPARATOR_INSET } from '@/components/Row';
import RowSeparator from '@/components/RowSeparator';
import { Snackbar, type SnackbarMessage } from '@/components/Snackbar';
import { SongRow } from '@/components/SongRow';
import { TabMenuButton } from '@/components/TabMenuButton';
import { TabScreen } from '@/components/TabScreen';
import { useAudioActions } from '@/hooks/useAudio';
import { useFocusHighlight } from '@/hooks/useFocusHighlight';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import useMusicLocations from '@/hooks/useMusicLocation';
import { useCurrentSongUri } from '@/hooks/usePlaybackState';
import { usePreferences } from '@/hooks/usePreferences';
import { useSimilarQueue } from '@/hooks/useSimilarQueue';
import { setAlbumFilter, useAlbumFilter } from '@/lib/albumFilter';
import { nameCollator } from '@/lib/collator';
import { LIBRARY_LIST_PROPS, fixedItemLayout } from '@/lib/listVirtualization';
import { clearLocateSongRequest, useLocateSongRequest } from '@/lib/locateSong';
import { usePlayStats } from '@/lib/playStats';
import { useTabReselect } from '@/lib/tabReselect';
import { spacing } from '@/theme';
import type { Song } from '@/types/songs';

/** Caps ranked modes so they stay a selection instead of the whole library. */
const RANKED_LIMIT = 50;

const MODES = ['all', 'recent', 'most'] as const;
type Mode = (typeof MODES)[number];

const MODE_LABELS: Record<Mode, string> = {
  all: 'All',
  recent: 'Recent',
  most: 'Most played',
};

const MODE_OPTIONS = MODES.map(option => MODE_LABELS[option]);

const SORTS = ['artistAsc', 'artistDesc', 'titleAsc', 'titleDesc'] as const;
type Sort = (typeof SORTS)[number];

const SORT_LABELS: Record<Sort, string> = {
  artistAsc: 'Artist A–Z',
  artistDesc: 'Artist Z–A',
  titleAsc: 'Song A–Z',
  titleDesc: 'Song Z–A',
};

const SORT_OPTIONS = SORTS.map(option => SORT_LABELS[option]);

const SONG_ACTIONS = [
  'Add to playlist',
  'Enqueue',
  'Play Next',
  'Play Now',
  'Play similar songs',
];

type SongListItemProps = Omit<
  ComponentProps<typeof SongRow>,
  'durationSeconds' | 'onPress' | 'onLongPress'
> & {
  song: Song;
  showSeparator: boolean;
  dividerColor: string;
  onPlay: (uri: string) => void;
  onOpenActions: (song: Song) => void;
};

/**
 * Memoized so a screen render (tab focus, locate) does not redraw every
 * mounted row, which takes most of a second on a long library.
 */
const SongListItem = memo(function SongListItem({
  song,
  showSeparator,
  dividerColor,
  onPlay,
  onOpenActions,
  ...row
}: SongListItemProps) {
  return (
    <Fragment>
      <SongRow
        {...row}
        durationSeconds={song.duration}
        onPress={() => onPlay(song.uri)}
        onLongPress={() => onOpenActions(song)}
      />
      {showSeparator ? (
        <RowSeparator
          dividerColor={dividerColor}
          insetStart={ROW_SEPARATOR_INSET}
        />
      ) : null}
    </Fragment>
  );
});

export default function SongsTab() {
  const {
    songs,
    releaseById,
    artistNameById,
    isScanning: isLibraryLoading,
  } = useMusicLocations();
  const { playTrack, queueEnqueue, queuePlayNext, queuePlayNow } =
    useAudioActions();
  const { playSimilar } = useSimilarQueue();
  const currentRoute = usePathname();
  const isFocused = useIsFocused();
  const currentUri = useCurrentSongUri(isFocused);
  const { colors, rippleColor, dividerColor } = useMaterialTheme();
  const [actionSong, setActionSong] = useState<Song | null>(null);
  const [pickerSong, setPickerSong] = useState<Song | null>(null);
  const [snackbar, setSnackbar] = useState<SnackbarMessage | null>(null);
  const [mode, setMode] = useState<Mode>('all');
  const [sort, setSort] = useState<Sort>('artistAsc');
  const { preferences } = usePreferences();
  const albumId = useAlbumFilter();
  useTabReselect('songs', () => {
    setAlbumFilter(null);
    setMode('all');
  });
  const showLastPlayed =
    preferences.showLastPlayedTime && albumId === null && mode === 'recent';
  // Session plays layered over the persisted counters. A–Z lists do not show
  // counts, so they skip re-rendering when a track starts playing.
  const played = usePlayStats(albumId === null && mode !== 'all');
  const albumTitle = albumId ? (releaseById.get(albumId)?.title ?? null) : null;
  const albumArtist = useMemo(() => {
    if (!albumId) return null;
    const song = songs.find(candidate => candidate.releaseId === albumId);
    return song ? getSongDisplayInfo(song, artistNameById).artist : null;
  }, [albumId, songs, artistNameById]);

  const lists = useMemo(() => {
    const lastPlayedAt = (song: Song) =>
      played.lastPlayedAt[song.uri] ?? song.lastPlayedAt ?? null;
    const playCount = (song: Song) =>
      song.playCount + (played.increments[song.uri] ?? 0);

    const recent = songs
      .filter(song => lastPlayedAt(song) != null)
      .sort((a, b) => (lastPlayedAt(b) ?? 0) - (lastPlayedAt(a) ?? 0))
      .slice(0, RANKED_LIMIT);

    const most = songs
      .filter(song => playCount(song) > 0)
      .sort((a, b) => {
        const byCount = playCount(b) - playCount(a);
        return byCount !== 0
          ? byCount
          : (lastPlayedAt(b) ?? 0) - (lastPlayedAt(a) ?? 0);
      })
      .slice(0, RANKED_LIMIT);

    return { all: songs, recent, most };
  }, [songs, played]);

  const listRef = useRef<FlatList<Song>>(null);
  const offsetsRef = useRef<Record<string, number>>({});
  const pendingOffsetRef = useRef<number | null>(null);
  const pendingFocusUriRef = useRef<string | null>(null);
  const scrollRetryRef = useRef(0);
  const { highlightedUri, highlight } = useFocusHighlight();
  const locateRequest = useLocateSongRequest();
  const listKey = albumId ?? mode;

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    offsetsRef.current[listKey] = event.nativeEvent.contentOffset.y;
  };

  const restoreOffset = () => {
    if (pendingOffsetRef.current === null) return;
    const offset = pendingOffsetRef.current;
    pendingOffsetRef.current = null;
    listRef.current?.scrollToOffset({ offset, animated: false });
  };

  const actionSheetInfo = useMemo(() => {
    if (!actionSong) return null;

    const { title, artist } = getSongDisplayInfo(actionSong, artistNameById);
    const releaseTitle = releaseById.get(actionSong.releaseId)?.title ?? null;
    const albumTitle = releaseTitle !== title ? releaseTitle : null;

    return {
      title,
      message: [artist || 'Unknown Artist', albumTitle]
        .filter(Boolean)
        .join(' · '),
    };
  }, [actionSong, artistNameById, releaseById]);

  const handleSongAction = (index: number) => {
    const song = actionSong;
    setActionSong(null);
    if (!song) return;

    switch (SONG_ACTIONS[index]) {
      case 'Add to playlist':
        setPickerSong(song);
        break;
      case 'Enqueue': {
        queueEnqueue(song.uri, currentRoute);
        const { title } = getSongDisplayInfo(song, artistNameById);
        setSnackbar({ id: Date.now(), text: `${title} queued` });
        break;
      }
      case 'Play Next': {
        queuePlayNext(song.uri, currentRoute);
        const { title } = getSongDisplayInfo(song, artistNameById);
        setSnackbar({ id: Date.now(), text: `${title} will play next` });
        break;
      }
      case 'Play Now':
        queuePlayNow(song.uri, currentRoute);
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

  useEffect(() => {
    pendingOffsetRef.current = offsetsRef.current[listKey] ?? 0;
    const frame = requestAnimationFrame(restoreOffset);
    return () => cancelAnimationFrame(frame);
  }, [listKey]);

  const visibleSongs = useMemo(() => {
    const base = albumId
      ? songs.filter(song => song.releaseId === albumId)
      : lists[mode];
    // Ranked modes carry their own order.
    if (albumId === null && mode !== 'all') return base;

    const isArtistSort = sort === 'artistAsc' || sort === 'artistDesc';
    const direction = sort === 'artistDesc' || sort === 'titleDesc' ? -1 : 1;
    const keyed = base.map(song => ({
      song,
      key: isArtistSort
        ? getSongDisplayInfo(song, artistNameById).artist
        : song.title,
    }));
    keyed.sort(
      (a, b) =>
        direction * nameCollator.compare(a.key, b.key) ||
        nameCollator.compare(a.song.title, b.song.title),
    );
    return keyed.map(entry => entry.song);
  }, [albumId, songs, lists, mode, sort, artistNameById]);

  const scrollToIndexCentered = (index: number) => {
    scrollRetryRef.current = 0;
    listRef.current?.scrollToIndex({
      index,
      viewPosition: 0.5,
      animated: true,
    });
  };

  const handleScrollToIndexFailed = (info: {
    averageItemLength: number;
    index: number;
  }) => {
    if (scrollRetryRef.current >= 1) return;
    scrollRetryRef.current += 1;
    listRef.current?.scrollToOffset({
      offset: info.averageItemLength * info.index,
      animated: false,
    });
    setTimeout(() => {
      listRef.current?.scrollToIndex({
        index: info.index,
        viewPosition: 0.5,
        animated: true,
      });
    }, 100);
  };

  useEffect(() => {
    const pending = pendingFocusUriRef.current;
    if (!pending) return;
    const index = visibleSongs.findIndex(song => song.uri === pending);
    if (index < 0) return;
    pendingFocusUriRef.current = null;
    const frame = requestAnimationFrame(() => {
      scrollToIndexCentered(index);
      highlight(pending);
    });
    return () => cancelAnimationFrame(frame);
  }, [visibleSongs, highlight]);

  useEffect(() => {
    // Wait until this tab is visible so the list is laid out before scrolling.
    if (!locateRequest || !isFocused) return;
    const { id, uri } = locateRequest;
    const index = visibleSongs.findIndex(song => song.uri === uri);
    if (index >= 0) {
      const frame = requestAnimationFrame(() => {
        scrollToIndexCentered(index);
        highlight(uri);
        clearLocateSongRequest(id);
      });
      return () => cancelAnimationFrame(frame);
    }
    clearLocateSongRequest(id);
    pendingFocusUriRef.current = uri;
    if (albumId !== null) setAlbumFilter(null);
    if (mode !== 'all') setMode('all');
  }, [locateRequest, isFocused, visibleSongs, albumId, mode, highlight]);

  const countLabel =
    albumId === null && mode !== 'all'
      ? `${MODE_LABELS[mode]} · ${visibleSongs.length} songs`
      : `${visibleSongs.length} songs`;

  const queueLabel = albumId
    ? `Album: ${albumTitle ?? 'Unknown Album'}`
    : mode === 'all'
      ? 'All songs'
      : MODE_LABELS[mode];

  const emptyMessage = albumId
    ? 'No songs in this album'
    : mode === 'recent'
      ? 'Nothing played yet'
      : mode === 'most'
        ? 'Nothing played yet'
        : isLibraryLoading
          ? 'Loading songs…'
          : 'No songs found';

  const playAll = () => {
    const firstSong = visibleSongs[0];
    if (!firstSong) return;
    void playTrack(firstSong.uri, {
      currentRoute,
      label: queueLabel,
      queue: createQueueFromSongList(visibleSongs, firstSong.uri),
    });
  };

  const playAllShuffled = () => {
    const firstSong = visibleSongs[0];
    if (!firstSong) return;
    void playTrack(
      firstSong.uri,
      {
        currentRoute,
        label: queueLabel,
        queue: createQueueFromSongList(visibleSongs, firstSong.uri),
      },
      { shuffle: true },
    );
  };

  const albumChip = albumId ? (
    <FilterChip
      label={[albumTitle ?? 'Album', albumArtist].filter(Boolean).join(' · ')}
      dismissLabel="Clear album filter"
      onDismiss={() => setAlbumFilter(null)}
      backgroundColor={colors.secondaryContainer}
      contentColor={colors.onSecondaryContainer}
      rippleColor={rippleColor}
    />
  ) : null;

  const playSongRef = useRef<(uri: string) => void>(() => {});
  playSongRef.current = uri =>
    void playTrack(uri, {
      currentRoute,
      label: queueLabel,
      queue: createQueueFromSongList(visibleSongs, uri),
    });
  const playSong = useCallback((uri: string) => playSongRef.current(uri), []);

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
              Songs
            </Text>
            <View className="flex-1" />
            {albumChip}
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
              accessibilityLabel={`Filter songs, ${MODE_LABELS[mode]}`}
              icon={FILTER_ICON}
              disabled={albumId !== null}
            />
            <FilterDropdown
              label={SORT_LABELS[sort]}
              options={SORT_OPTIONS}
              selectedIndex={SORTS.indexOf(sort)}
              onSelect={index => {
                const next = SORTS[index];
                if (next) setSort(next);
              }}
              accessibilityLabel={`Sort songs, ${SORT_LABELS[sort]}`}
              icon={SORT_ICON}
              disabled={albumId === null && mode !== 'all'}
            />
            <IconButton
              icon={{ ios: 'shuffle', android: 'shuffle', web: 'shuffle' }}
              accessibilityLabel={`Shuffle all, ${visibleSongs.length} songs`}
              disabled={visibleSongs.length === 0}
              onPress={playAllShuffled}
              size={40}
              iconSize={20}
            />
            <PlayButton
              variant="circle"
              tone="flat"
              size={40}
              iconSize={22}
              accessibilityLabel={`Play all, ${visibleSongs.length} songs`}
              disabled={visibleSongs.length === 0}
              onPress={playAll}
            />
          </>
        }
      >
        {({ listMaxHeight, rowPitch, onRowLayout }) => (
          <FlatList
            ref={listRef}
            {...LIBRARY_LIST_PROPS}
            getItemLayout={fixedItemLayout(rowPitch)}
            data={visibleSongs}
            keyExtractor={song => song.uri}
            onScroll={handleScroll}
            scrollEventThrottle={16}
            onContentSizeChange={restoreOffset}
            onScrollToIndexFailed={handleScrollToIndexFailed}
            extraData={`${currentUri}|${mode}|${sort}|${albumId ?? ''}|${showLastPlayed}|${highlightedUri ?? ''}`}
            className="shrink"
            style={{ maxHeight: listMaxHeight }}
            contentContainerStyle={{ paddingBottom: spacing.sm }}
            ListEmptyComponent={<ListEmptyText>{emptyMessage}</ListEmptyText>}
            renderItem={({ item: song, index }) => {
              const release = releaseById.get(song.releaseId);
              const { title: songTitle, artist: artistNames } =
                getSongDisplayInfo(song, artistNameById);
              const albumTitle =
                release && release.title !== song.title ? release.title : null;
              const subtitle = [artistNames || 'Unknown Artist', albumTitle]
                .filter(Boolean)
                .join(' · ');
              const lastPlayedAt = showLastPlayed
                ? (played.lastPlayedAt[song.uri] ?? song.lastPlayedAt ?? null)
                : null;
              const isCurrent = currentUri === song.uri;
              const nextIsCurrent =
                currentUri != null &&
                visibleSongs[index + 1]?.uri === currentUri;
              const showSeparator =
                index < visibleSongs.length - 1 && !isCurrent && !nextIsCurrent;

              return (
                <SongListItem
                  song={song}
                  title={songTitle}
                  subtitle={subtitle}
                  artworkUri={release?.artworkUri ?? null}
                  lastPlayedAt={lastPlayedAt}
                  highlighted={isCurrent}
                  focused={highlightedUri === song.uri}
                  showSeparator={showSeparator}
                  iconColor={colors.onSurfaceVariant}
                  rippleColor={rippleColor}
                  dividerColor={dividerColor}
                  onPlay={playSong}
                  onOpenActions={setActionSong}
                  onLayout={index === 0 ? onRowLayout : undefined}
                />
              );
            }}
          />
        )}
      </ListCard>

      <ActionSheet
        visible={actionSong !== null}
        title={actionSheetInfo?.title}
        message={actionSheetInfo?.message}
        options={SONG_ACTIONS}
        onSelect={handleSongAction}
        onCancel={() => setActionSong(null)}
      />

      <PlaylistPicker
        visible={pickerSong !== null}
        songIds={pickerSong ? [pickerSong.id] : null}
        onClose={() => setPickerSong(null)}
        onResult={text => setSnackbar({ id: Date.now(), text })}
      />
      <Snackbar message={snackbar} onDismiss={() => setSnackbar(null)} />
    </TabScreen>
  );
}
