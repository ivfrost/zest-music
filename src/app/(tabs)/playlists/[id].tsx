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
import { PlaylistPicker } from '@/components/PlaylistPicker';
import { PressableScale } from '@/components/PressableScale';
import { ROW_SEPARATOR_INSET } from '@/components/Row';
import RowSeparator from '@/components/RowSeparator';
import { Snackbar, type SnackbarMessage } from '@/components/Snackbar';
import { SongRow } from '@/components/SongRow';
import { removeSongFromPlaylist } from '@/db/library';
import { useAudio, useAudioActions } from '@/hooks/useAudio';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import useMusicLocations from '@/hooks/useMusicLocation';
import {
  useLibraryDatabase,
  usePlaylistSongIds,
  usePlaylists,
} from '@/hooks/usePlaylists';
import { SEPARATOR_HEIGHT } from '@/hooks/useWholeRowList';
import { MINI_PLAYER_CLEARANCE } from '@/lib/layout';
import {
  DENSE_ROW_HEIGHT,
  LIBRARY_LIST_PROPS,
  fixedItemLayout,
} from '@/lib/listVirtualization';
import { spacing } from '@/theme';
import type { Song } from '@/types/songs';
import { Stack, useLocalSearchParams, usePathname } from 'expo-router';
import { Fragment, useMemo, useState } from 'react';
import { FlatList, Text, View } from 'react-native';

const songLabel = (count: number) =>
  count === 1 ? '1 song' : `${count} songs`;

const SONG_ACTIONS = [
  'Add to playlist',
  'Enqueue',
  'Play Next',
  'Play Now',
  'Remove from playlist',
];

export default function PlaylistDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const playlistId = typeof id === 'string' ? id : '';
  const currentRoute = usePathname();
  const { colors, rippleColor, dividerColor } = useMaterialTheme();
  const { songs, releaseById, artistNameById } = useMusicLocations();
  const { currentUri } = useAudio();
  const { playTrack, queueEnqueue, queuePlayNext, queuePlayNow } =
    useAudioActions();
  const db = useLibraryDatabase();
  const playlists = usePlaylists();
  const songIds = usePlaylistSongIds(playlistId);
  const [actionSong, setActionSong] = useState<Song | null>(null);
  const [pickerSong, setPickerSong] = useState<Song | null>(null);
  const [coverEditorOpen, setCoverEditorOpen] = useState(false);
  const [snackbar, setSnackbar] = useState<SnackbarMessage | null>(null);

  const playlist =
    playlists.find(candidate => candidate.id === playlistId) ?? null;
  const songsById = useMemo(
    () => new Map(songs.map(song => [song.id, song])),
    [songs],
  );
  const playlistSongs = useMemo(
    () =>
      songIds.flatMap(songId => {
        const song = songsById.get(songId);
        return song ? [song] : [];
      }),
    [songIds, songsById],
  );

  const hasSongs = playlistSongs.length > 0;
  const firstArtworkUri = playlistSongs[0]
    ? (releaseById.get(playlistSongs[0].releaseId)?.artworkUri ?? null)
    : null;
  const rowPitch = DENSE_ROW_HEIGHT + SEPARATOR_HEIGHT;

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
      case 'Remove from playlist':
        void removeFromPlaylist(song);
        break;
    }
  };

  const removeFromPlaylist = async (song: Song) => {
    try {
      const removed = await removeSongFromPlaylist(db, song.id, playlistId);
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

  return (
    <View
      style={{ flex: 1, paddingBottom: MINI_PLAYER_CLEARANCE }}
      className="bg-background"
    >
      <Stack.Screen
        options={{
          title: playlist?.title ?? 'Playlist',
          headerRight: playlist
            ? () => (
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel={`Change cover for ${playlist.title}`}
                  hitSlop={8}
                  onPress={() => setCoverEditorOpen(true)}
                  android_ripple={{ color: rippleColor, borderless: true }}
                  className="overflow-hidden rounded-md3-sm"
                >
                  <PlaylistCover
                    iconKey={playlist.coverIcon}
                    colorKey={playlist.coverColor}
                    artworkUri={firstArtworkUri}
                    size={32}
                    radius={8}
                  />
                </PressableScale>
              )
            : undefined,
        }}
      />

      <View className="mx-4 mt-4 flex-1 overflow-hidden rounded-md3-xl bg-surface-container-low">
        <View className="min-h-12 flex-row items-center py-1 pl-5 pr-3">
          <Text className="flex-1 text-label-large font-medium text-on-surface-variant">
            {songLabel(playlistSongs.length)}
          </Text>
          <IconButton
            icon={{ ios: 'shuffle', android: 'shuffle', web: 'shuffle' }}
            accessibilityLabel={`Shuffle playlist, ${playlistSongs.length} songs`}
            disabled={!hasSongs}
            onPress={() => playFirst(true)}
            size={40}
            iconSize={20}
          />
          <PlayButton
            variant="circle"
            tone="flat"
            size={40}
            iconSize={22}
            accessibilityLabel={`Play playlist, ${playlistSongs.length} songs`}
            disabled={!hasSongs}
            onPress={() => playFirst(false)}
          />
        </View>

        <FlatList
          className="flex-1"
          {...LIBRARY_LIST_PROPS}
          getItemLayout={fixedItemLayout(rowPitch)}
          data={playlistSongs}
          extraData={currentUri}
          keyExtractor={song => song.id}
          contentContainerStyle={{ paddingBottom: spacing.sm }}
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
        visible={pickerSong !== null}
        songId={pickerSong?.id ?? null}
        onClose={() => setPickerSong(null)}
        onResult={text => setSnackbar({ id: Date.now(), text })}
      />
      <PlaylistCoverDialog
        visible={coverEditorOpen && playlist !== null}
        playlist={playlist}
        onClose={() => setCoverEditorOpen(false)}
        onResult={text => setSnackbar({ id: Date.now(), text })}
      />
      <Snackbar message={snackbar} onDismiss={() => setSnackbar(null)} />
    </View>
  );
}
