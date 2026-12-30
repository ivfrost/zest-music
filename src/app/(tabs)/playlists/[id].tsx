import {
  createQueueFromSongList,
  getSongDisplayInfo,
} from '@/audio/trackHelpers';
import { ActionSheet } from '@/components/ActionSheet';
import { EmptyState } from '@/components/EmptyState';
import { IconButton } from '@/components/IconButton';
import { PlayButton } from '@/components/PlayButton';
import { PlaylistCover } from '@/components/PlaylistCover';
import { PlaylistCoverDialog } from '@/components/PlaylistCoverDialog';
import { PlaylistNameDialog } from '@/components/PlaylistNameDialog';
import { PlaylistPicker } from '@/components/PlaylistPicker';
import { PressableScale } from '@/components/PressableScale';
import { ReorderableSongItem } from '@/components/ReorderableSongItem';
import { ROW_SEPARATOR_INSET } from '@/components/Row';
import RowSeparator from '@/components/RowSeparator';
import { Snackbar, type SnackbarMessage } from '@/components/Snackbar';
import {
  deletePlaylist,
  removeSongFromPlaylist,
  reorderPlaylistSongs,
  setPlaylistCoverSong,
} from '@/db/library';
import { useAudioActions } from '@/hooks/useAudio';
import { useFavoriteSync } from '@/hooks/useListenBrainz';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import useMusicLocations from '@/hooks/useMusicLocation';
import { useCurrentSongUri } from '@/hooks/usePlaybackState';
import {
  useLibraryDatabase,
  usePlaylistSongIds,
  usePlaylists,
} from '@/hooks/usePlaylists';
import { useSimilarQueue } from '@/hooks/useSimilarQueue';
import { SEPARATOR_HEIGHT } from '@/hooks/useWholeRowList';
import { MINI_PLAYER_CLEARANCE } from '@/lib/layout';
import {
  DENSE_ROW_HEIGHT,
  LIBRARY_LIST_PROPS,
  fixedItemLayout,
} from '@/lib/listVirtualization';
import { clearLocateSongRequest, useLocateSongRequest } from '@/lib/locateSong';
import { uniqueCopyTitle } from '@/lib/playlistNames';
import { queueSongs, queuedSongsMessage } from '@/lib/songQueue';
import { spacing } from '@/theme';
import type { Song } from '@/types/songs';
import * as Haptics from 'expo-haptics';
import {
  Stack,
  router,
  useIsFocused,
  useLocalSearchParams,
  usePathname,
} from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Text, View } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';

const songLabel = (count: number) =>
  count === 1 ? '1 song' : `${count} songs`;

const SONG_ACTIONS = [
  'Add to playlist',
  'Enqueue',
  'Play Next',
  'Play Now',
  'Play similar songs',
  'Use as playlist cover',
  'Remove from playlist',
];

export default function PlaylistDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const playlistId = typeof id === 'string' ? id : '';
  const currentRoute = usePathname();
  const { colors, rippleColor, dividerColor } = useMaterialTheme();
  const { songs, releaseById, artistNameById } = useMusicLocations();
  const { playTrack, queueEnqueue, queuePlayNext, queuePlayNow } =
    useAudioActions();
  const { playSimilar } = useSimilarQueue();
  const db = useLibraryDatabase();
  const playlists = usePlaylists();
  const songIds = usePlaylistSongIds(playlistId);
  const [actionSong, setActionSong] = useState<Song | null>(null);
  const [pickerSongIds, setPickerSongIds] = useState<readonly string[] | null>(
    null,
  );
  const [coverEditorOpen, setCoverEditorOpen] = useState(false);
  const [nameDialog, setNameDialog] = useState<'rename' | 'duplicate' | null>(
    null,
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const { noteFavoriteChange } = useFavoriteSync();
  const [snackbar, setSnackbar] = useState<SnackbarMessage | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [pendingOrder, setPendingOrder] = useState<string[] | null>(null);

  const playlist =
    playlists.find(candidate => candidate.id === playlistId) ?? null;
  const songsById = useMemo(
    () => new Map(songs.map(song => [song.id, song])),
    [songs],
  );
  const orderedSongIds = useMemo(() => {
    if (!pendingOrder) return songIds;
    const available = new Set(songIds);
    const ordered = pendingOrder.filter(id => available.has(id));
    for (const id of songIds) {
      if (!ordered.includes(id)) ordered.push(id);
    }
    return ordered;
  }, [pendingOrder, songIds]);
  const playlistSongs = useMemo(
    () =>
      orderedSongIds.flatMap(songId => {
        const song = songsById.get(songId);
        return song ? [song] : [];
      }),
    [orderedSongIds, songsById],
  );

  useEffect(() => {
    if (!pendingOrder) return;
    if (
      pendingOrder.length === songIds.length &&
      pendingOrder.every((id, index) => songIds[index] === id)
    ) {
      setPendingOrder(null);
    }
  }, [pendingOrder, songIds]);

  const isFocused = useIsFocused();
  const currentUri = useCurrentSongUri(isFocused);
  const locateRequest = useLocateSongRequest();
  const listRef = useRef<FlatList<Song>>(null);
  const [listHeight, setListHeight] = useState(0);
  const [headerHeight, setHeaderHeight] = useState(0);

  const hasSongs = playlistSongs.length > 0;
  const coverSong =
    playlistSongs.find(song => song.id === playlist?.coverArtworkSongId) ??
    (playlist?.isFavorites ? undefined : playlistSongs[0]);
  const coverArtworkUri = coverSong
    ? (releaseById.get(coverSong.releaseId)?.artworkUri ?? null)
    : null;
  const coverSongOptions = useMemo(
    () =>
      playlistSongs.map(song => ({
        id: song.id,
        title: getSongDisplayInfo(song, artistNameById).title,
        artworkUri: releaseById.get(song.releaseId)?.artworkUri ?? null,
      })),
    [playlistSongs, releaseById, artistNameById],
  );
  const rowPitch = DENSE_ROW_HEIGHT + SEPARATOR_HEIGHT;
  const dragFrom = useSharedValue(-1);
  const dragTo = useSharedValue(-1);
  const dragY = useSharedValue(0);
  const dragPitch = useSharedValue(rowPitch);

  useEffect(() => {
    dragPitch.value = rowPitch;
  }, [dragPitch, rowPitch]);

  useEffect(() => {
    // Wait for the songs and the layout the offset depends on.
    if (!locateRequest || !isFocused || !hasSongs) return;
    if (!listHeight || !headerHeight) return;
    const { id, uri } = locateRequest;
    const index = playlistSongs.findIndex(song => song.uri === uri);
    if (index < 0) {
      // The song left this playlist; Songs picks the request up.
      router.navigate('/songs');
      return;
    }
    const frame = requestAnimationFrame(() => {
      const centered =
        headerHeight + index * rowPitch - (listHeight - rowPitch) / 2;
      listRef.current?.scrollToOffset({
        offset: Math.max(0, centered),
        animated: false,
      });
      clearLocateSongRequest(id);
    });
    return () => cancelAnimationFrame(frame);
  }, [
    locateRequest,
    isFocused,
    hasSongs,
    listHeight,
    headerHeight,
    playlistSongs,
    rowPitch,
  ]);

  const handleDragStart = () => {
    setIsDragging(true);
    void Haptics.selectionAsync();
  };

  const commitReorder = (from: number, to: number) => {
    setIsDragging(false);
    if (from === to) return;
    const ids = playlistSongs.map(song => song.id);
    if (from < 0 || from >= ids.length || to < 0 || to >= ids.length) return;
    const next = [...ids];
    const [moved] = next.splice(from, 1);
    if (!moved) return;
    next.splice(to, 0, moved);
    setPendingOrder(next);
    void Haptics.selectionAsync();
    void reorderPlaylistSongs(db, playlistId, next).catch(error => {
      console.warn('[Playlists] Could not reorder playlist', error);
      setPendingOrder(null);
      setSnackbar({ id: Date.now(), text: 'Could not reorder playlist' });
    });
  };

  const playFirst = (shuffle: boolean) => {
    const firstSong = playlistSongs[0];
    if (!firstSong) return;
    void playTrack(
      firstSong.uri,
      {
        currentRoute,
        label: playlist ? `Playlist: ${playlist.title}` : 'Playlist',
        queue: createQueueFromSongList(playlistSongs, firstSong.uri),
      },
      shuffle ? { shuffle: true } : undefined,
    );
  };

  const handleSongAction = (index: number) => {
    const song = actionSong;
    setActionSong(null);
    if (!song) return;

    switch (SONG_ACTIONS[index]) {
      case 'Add to playlist':
        setPickerSongIds([song.id]);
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
      case 'Use as playlist cover':
        void useAsCover(song);
        break;
      case 'Remove from playlist':
        void removeFromPlaylist(song);
        break;
    }
  };

  const useAsCover = async (song: Song) => {
    try {
      const saved = await setPlaylistCoverSong(db, playlistId, song.id);
      const { title } = getSongDisplayInfo(song, artistNameById);
      setSnackbar({
        id: Date.now(),
        text: saved ? `Using ${title} as cover` : 'Could not set cover',
      });
    } catch (error) {
      console.warn('[Playlists] Could not set cover song', error);
      setSnackbar({ id: Date.now(), text: 'Could not set cover' });
    }
  };

  const removeFromPlaylist = async (song: Song) => {
    try {
      const removed = await removeSongFromPlaylist(db, song.id, playlistId);
      if (removed && playlist?.isFavorites) {
        noteFavoriteChange([song.id], false);
      }
      const { title } = getSongDisplayInfo(song, artistNameById);
      setSnackbar({
        id: Date.now(),
        text: removed
          ? `Removed ${title}`
          : 'Song is already out of the playlist',
      });
    } catch (error) {
      console.warn('[Playlists] Could not remove song', error);
      setSnackbar({ id: Date.now(), text: 'Could not remove song' });
    }
  };

  const playlistMenuOptions = [
    ...(hasSongs
      ? ['Play all next', 'Add all to queue', 'Add all to playlist']
      : []),
    ...(playlist?.isFavorites
      ? ['Duplicate playlist']
      : ['Rename playlist', 'Duplicate playlist', 'Delete playlist']),
  ];

  const confirmDeletePlaylist = () => {
    if (!playlist || playlist.isFavorites) return;
    Alert.alert(
      'Delete playlist?',
      `“${playlist.title}” will be removed. Its songs stay in your library.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              try {
                const deleted = await deletePlaylist(db, playlist.id);
                if (deleted) {
                  router.replace('/playlists');
                } else {
                  setSnackbar({ id: Date.now(), text: 'Playlist not found' });
                }
              } catch (error) {
                console.warn('[Playlists] Could not delete playlist', error);
                setSnackbar({
                  id: Date.now(),
                  text: 'Could not delete playlist',
                });
              }
            })();
          },
        },
      ],
    );
  };

  const handlePlaylistAction = (index: number) => {
    switch (playlistMenuOptions[index]) {
      case 'Play all next':
      case 'Add all to queue': {
        const position =
          playlistMenuOptions[index] === 'Play all next' ? 'next' : 'end';
        const count = queueSongs(
          playlistSongs,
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
        break;
      }
      case 'Add all to playlist':
        setPickerSongIds(playlistSongs.map(song => song.id));
        break;
      case 'Rename playlist':
        setNameDialog('rename');
        break;
      case 'Duplicate playlist':
        setNameDialog('duplicate');
        break;
      case 'Delete playlist':
        confirmDeletePlaylist();
        break;
    }
  };

  return (
    <View
      style={{ flex: 1, paddingBottom: MINI_PLAYER_CLEARANCE }}
      className="bg-background"
    >
      <Stack.Screen
        options={{
          title: '',
          headerRight: playlist
            ? () => (
                <IconButton
                  icon={{
                    ios: 'ellipsis',
                    android: 'more_vert',
                    web: 'more_vert',
                  }}
                  accessibilityLabel="Playlist actions"
                  tintColor={colors.onBackground}
                  onPress={() => setMenuOpen(true)}
                />
              )
            : undefined,
        }}
      />

      <View className="mx-4 mt-4 flex-1 overflow-hidden rounded-md3-xl bg-surface-container-low">
        <FlatList
          ref={listRef}
          className="flex-1"
          onLayout={event => setListHeight(event.nativeEvent.layout.height)}
          {...LIBRARY_LIST_PROPS}
          removeClippedSubviews={false}
          scrollEnabled={!isDragging}
          getItemLayout={fixedItemLayout(rowPitch)}
          data={playlistSongs}
          extraData={currentUri}
          keyExtractor={song => song.id}
          contentContainerStyle={{ paddingBottom: spacing.sm }}
          ListHeaderComponent={
            <View
              onLayout={event =>
                setHeaderHeight(event.nativeEvent.layout.height)
              }
              style={{
                alignItems: 'center',
                paddingHorizontal: 20,
                paddingTop: 24,
                paddingBottom: 16,
              }}
            >
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={`Change cover for ${playlist?.title ?? 'playlist'}`}
                accessibilityHint="Opens the cover editor"
                disabled={!playlist}
                onPress={() => setCoverEditorOpen(true)}
                android_ripple={{ color: rippleColor }}
                style={{ borderRadius: 20, overflow: 'hidden' }}
              >
                <PlaylistCover
                  iconKey={playlist?.coverIcon}
                  colorKey={playlist?.coverColor}
                  artworkUri={coverArtworkUri}
                  fallback={playlist?.coverFallback}
                  size={160}
                  radius={20}
                />
                <View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    right: 10,
                    bottom: 10,
                    width: 36,
                    height: 36,
                    borderRadius: 18,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: colors.primaryContainer,
                    borderWidth: 2,
                    borderColor: colors.surfaceContainerLow,
                  }}
                >
                  <SymbolView
                    name={{ ios: 'pencil', android: 'edit', web: 'edit' }}
                    size={18}
                    tintColor={colors.onPrimaryContainer}
                  />
                </View>
              </PressableScale>
              <Text
                numberOfLines={2}
                className="text-center text-headline-small font-semibold text-on-surface"
                style={{ marginTop: 20 }}
              >
                {playlist?.title ?? 'Playlist'}
              </Text>
              <Text
                className="text-body-medium text-on-surface-variant"
                style={{ marginTop: 4 }}
              >
                {songLabel(playlistSongs.length)}
              </Text>
              <View
                className="flex-row items-center"
                style={{ marginTop: 20, columnGap: 12 }}
              >
                <PlayButton
                  variant="pill"
                  tone="filled"
                  label="Play"
                  iconSize={22}
                  accessibilityLabel={`Play playlist, ${playlistSongs.length} songs`}
                  disabled={!hasSongs}
                  onPress={() => playFirst(false)}
                />
                <IconButton
                  variant="tonal"
                  icon={{ ios: 'shuffle', android: 'shuffle', web: 'shuffle' }}
                  accessibilityLabel={`Shuffle playlist, ${playlistSongs.length} songs`}
                  disabled={!hasSongs}
                  onPress={() => playFirst(true)}
                  size={48}
                  iconSize={24}
                />
              </View>
            </View>
          }
          ListEmptyComponent={
            <EmptyState
              title="No songs in this playlist"
              description="Long-press a song and choose Add to playlist"
              icon={{
                ios: 'music.note.list',
                android: 'queue_music',
                web: 'queue_music',
              }}
            />
          }
          renderItem={({ item: song, index }) => {
            const release = releaseById.get(song.releaseId);
            const { title, artist } = getSongDisplayInfo(song, artistNameById);
            const albumTitle =
              release && release.title !== song.title ? release.title : null;
            const subtitle = [artist || 'Unknown Artist', albumTitle]
              .filter(Boolean)
              .join(' · ');
            const isCurrent = currentUri === song.uri;
            const nextIsCurrent =
              currentUri != null &&
              playlistSongs[index + 1]?.uri === currentUri;
            const showSeparator =
              index < playlistSongs.length - 1 && !isCurrent && !nextIsCurrent;

            return (
              <Fragment>
                <ReorderableSongItem
                  index={index}
                  count={playlistSongs.length}
                  title={title}
                  subtitle={subtitle}
                  artworkUri={release?.artworkUri ?? null}
                  durationSeconds={song.duration}
                  highlighted={isCurrent}
                  iconColor={
                    isCurrent
                      ? colors.onSecondaryContainer
                      : colors.onSurfaceVariant
                  }
                  rippleColor={rippleColor}
                  background={colors.surfaceContainerLow}
                  dragFrom={dragFrom}
                  dragTo={dragTo}
                  dragY={dragY}
                  dragPitch={dragPitch}
                  onDragStart={handleDragStart}
                  onDragEnd={commitReorder}
                  onPress={() =>
                    void playTrack(song.uri, {
                      currentRoute,
                      label: playlist
                        ? `Playlist: ${playlist.title}`
                        : 'Playlist',
                      queue: createQueueFromSongList(playlistSongs, song.uri),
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
        {/* Covers the separator at the viewport edge; sits over row padding only. */}
        <View
          pointerEvents="none"
          className="absolute inset-x-0 bottom-0 bg-surface-container-low"
          style={{ height: SEPARATOR_HEIGHT + 1 }}
        />
      </View>

      <ActionSheet
        visible={menuOpen && playlist !== null}
        title={playlist?.title}
        message={playlist ? songLabel(playlist.songCount) : undefined}
        options={playlistMenuOptions}
        onSelect={index => {
          setMenuOpen(false);
          handlePlaylistAction(index);
        }}
        onCancel={() => setMenuOpen(false)}
      />
      <ActionSheet
        visible={actionSong !== null}
        title={
          actionSong
            ? getSongDisplayInfo(actionSong, artistNameById).title
            : undefined
        }
        message={playlist?.title}
        options={SONG_ACTIONS}
        onSelect={handleSongAction}
        onCancel={() => setActionSong(null)}
      />
      <PlaylistPicker
        visible={pickerSongIds !== null}
        songIds={pickerSongIds}
        onClose={() => setPickerSongIds(null)}
        onResult={text => setSnackbar({ id: Date.now(), text })}
      />
      <PlaylistCoverDialog
        visible={coverEditorOpen && playlist !== null}
        playlist={playlist}
        artworkUri={coverArtworkUri}
        coverSongs={coverSongOptions}
        onClose={() => setCoverEditorOpen(false)}
        onResult={text => setSnackbar({ id: Date.now(), text })}
      />
      <PlaylistNameDialog
        visible={nameDialog !== null}
        playlist={
          nameDialog === 'rename' && playlist
            ? { id: playlist.id, title: playlist.title }
            : null
        }
        duplicateOf={
          nameDialog === 'duplicate' && playlist
            ? { id: playlist.id, title: playlist.title }
            : null
        }
        initialName={
          nameDialog === 'duplicate' && playlist
            ? uniqueCopyTitle(
                playlists.map(candidate => candidate.title),
                playlist.title,
              )
            : undefined
        }
        onClose={() => setNameDialog(null)}
        onSaved={(title, savedId) => {
          if (nameDialog === 'rename') {
            setSnackbar({ id: Date.now(), text: `Renamed to ${title}` });
            return;
          }
          router.replace({
            pathname: '/playlists/[id]',
            params: { id: savedId },
          } as never);
        }}
      />
      <Snackbar message={snackbar} onDismiss={() => setSnackbar(null)} />
    </View>
  );
}
