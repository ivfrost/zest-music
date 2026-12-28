import { router, useLocalSearchParams, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SymbolView } from 'expo-symbols';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  createQueueFromSongList,
  getSongDisplayInfo,
} from '@/audio/trackHelpers';
import { ActionSheet } from '@/components/ActionSheet';
import { EmptyState } from '@/components/EmptyState';
import { PlaylistPicker } from '@/components/PlaylistPicker';
import { useRowSeparator } from '@/components/RowSeparator';
import { Snackbar, type SnackbarMessage } from '@/components/Snackbar';
import { SongRow } from '@/components/SongRow';
import { removeSongFromPlaylist } from '@/db/library';
import { useAudio } from '@/hooks/useAudio';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import useMusicLocations from '@/hooks/useMusicLocation';
import {
  useLibraryDatabase,
  usePlaylistSongIds,
  usePlaylists,
} from '@/hooks/usePlaylists';
import { SEPARATOR_HEIGHT } from '@/hooks/useWholeRowList';
import { MINI_PLAYER_CLEARANCE } from '@/lib/layout';
import { spacing } from '@/theme';
import type { Song } from '@/types/songs';

const BACK_ICON = {
  ios: 'chevron.left',
  android: 'arrow_back',
  web: 'arrow_back',
} as const;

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
  const insets = useSafeAreaInsets();
  const currentRoute = usePathname();
  const { colors, rippleColor, dividerColor } = useMaterialTheme();
  const renderSeparator = useRowSeparator(dividerColor, 88);
  const { songs, releaseById, artistNameById } = useMusicLocations();
  const { playTrack, queueEnqueue, queuePlayNext, queuePlayNow } = useAudio();
  const db = useLibraryDatabase();
  const playlists = usePlaylists();
  const songIds = usePlaylistSongIds(playlistId);
  const [actionSong, setActionSong] = useState<Song | null>(null);
  const [pickerSong, setPickerSong] = useState<Song | null>(null);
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
      case 'Enqueue':
        queueEnqueue(song.uri, currentRoute);
        break;
      case 'Play Next':
        queuePlayNext(song.uri, currentRoute);
        break;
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
      style={{
        flex: 1,
        paddingTop: insets.top,
        paddingBottom: MINI_PLAYER_CLEARANCE,
      }}
      className="bg-background"
    >
      <StatusBar style="auto" />

      <View className="h-12 flex-row items-center gap-3 pr-4">
        <View className="h-12 w-12 overflow-hidden rounded-md3-full">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            onPress={() => router.back()}
            android_ripple={{ color: rippleColor, borderless: true }}
            style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
            className="h-full w-full items-center justify-center"
          >
            <SymbolView
              name={BACK_ICON}
              size={24}
              tintColor={colors.onSurface}
            />
          </Pressable>
        </View>

        <Text
          accessibilityRole="header"
          numberOfLines={1}
          className="flex-1 text-title-large font-medium text-on-surface"
        >
          {playlist?.title ?? 'Playlist'}
        </Text>
      </View>

      <View className="mx-4 mt-3 flex-1 overflow-hidden rounded-md3-xl bg-surface-container-low">
        <View className="flex-row items-center py-1 pl-5 pr-3">
          <Text className="flex-1 text-body-medium text-on-surface-variant">
            {songLabel(playlistSongs.length)}
          </Text>
          <View className="overflow-hidden rounded-md3-full">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Shuffle playlist, ${playlistSongs.length} songs`}
              accessibilityState={{ disabled: !hasSongs }}
              disabled={!hasSongs}
              onPress={() => playFirst(true)}
              android_ripple={{ color: rippleColor, borderless: true }}
              style={({ pressed }) => ({
                opacity: !hasSongs ? 0.24 : pressed ? 0.7 : 1,
              })}
              className="h-12 w-12 items-center justify-center"
            >
              <SymbolView
                name={{ ios: 'shuffle', android: 'shuffle', web: 'shuffle' }}
                size={20}
                tintColor={colors.onSurfaceVariant}
              />
            </Pressable>
          </View>
          <View className="overflow-hidden rounded-md3-full">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Play playlist, ${playlistSongs.length} songs`}
              accessibilityState={{ disabled: !hasSongs }}
              disabled={!hasSongs}
              onPress={() => playFirst(false)}
              android_ripple={{ color: rippleColor, borderless: true }}
              style={({ pressed }) => ({
                opacity: !hasSongs ? 0.24 : pressed ? 0.7 : 1,
              })}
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

        <FlatList
          className="flex-1"
          data={playlistSongs}
          keyExtractor={song => song.id}
          ItemSeparatorComponent={renderSeparator}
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
          renderItem={({ item: song }) => {
            const release = releaseById.get(song.releaseId);
            const { title, artist } = getSongDisplayInfo(song, artistNameById);
            const albumTitle =
              release && release.title !== song.title ? release.title : null;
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
                    label: playlist
                      ? `Playlist: ${playlist.title}`
                      : 'Playlist',
                    queue: createQueueFromSongList(playlistSongs, song.uri),
                  })
                }
                onLongPress={() => setActionSong(song)}
              />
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
      <Snackbar message={snackbar} onDismiss={() => setSnackbar(null)} />
    </View>
  );
}
