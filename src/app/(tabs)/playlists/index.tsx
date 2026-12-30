import { ActionSheet } from '@/components/ActionSheet';
import { FilterDropdown, SORT_ICON } from '@/components/FilterDropdown';
import { IconButton } from '@/components/IconButton';
import { ListCard } from '@/components/ListCard';
import { PlaylistCoverDialog } from '@/components/PlaylistCoverDialog';
import { PlaylistNameDialog } from '@/components/PlaylistNameDialog';
import { PlaylistPicker } from '@/components/PlaylistPicker';
import { PressableScale } from '@/components/PressableScale';
import { ROW_SEPARATOR_INSET, Row } from '@/components/Row';
import { useRowSeparator } from '@/components/RowSeparator';
import { Snackbar, type SnackbarMessage } from '@/components/Snackbar';
import { TabMenuButton } from '@/components/TabMenuButton';
import { TabScreen } from '@/components/TabScreen';
import { deletePlaylist, setPlaylistPinned } from '@/db/library';
import { useAudio, useAudioActions } from '@/hooks/useAudio';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import useMusicLocations from '@/hooks/useMusicLocation';
import {
  type PlaylistSummary,
  useLibraryDatabase,
  usePlaylistSongIds,
  usePlaylists,
} from '@/hooks/usePlaylists';
import { nameCollator } from '@/lib/collator';
import {
  DENSE_ROW_HEIGHT,
  LIBRARY_LIST_PROPS,
  fixedItemLayout,
} from '@/lib/listVirtualization';
import { queueSongs, queuedSongsMessage } from '@/lib/songQueue';
import { spacing } from '@/theme';
import { router, usePathname } from 'expo-router';
import { type ComponentProps, Fragment, useMemo, useState } from 'react';
import { Alert, FlatList, Text, View } from 'react-native';

const PLUS_ICON = {
  ios: 'plus',
  android: 'add',
  web: 'add',
} as const;

const QUEUE_ICON = {
  ios: 'music.note.list',
  android: 'queue_music',
  web: 'queue_music',
} as const;

const DISCOVER_ICON = {
  ios: 'sparkles',
  android: 'explore',
  web: 'explore',
} as const;

const songLabel = (count: number) =>
  count === 1 ? '1 song' : `${count} songs`;

const SORT_OPTIONS = ['Name A–Z', 'Name Z–A'];

const QUEUE_ACTIONS = ['Play all next', 'Add all to queue', 'Add to playlist'];

function playlistActions(playlist: PlaylistSummary | null): string[] {
  if (!playlist) return [];
  const actions: string[] = [];
  if (playlist.songCount > 0) actions.push(...QUEUE_ACTIONS);
  if (playlist.isFavorites) actions.push('Change cover');
  else {
    actions.push(
      playlist.pinned ? 'Unpin playlist' : 'Pin playlist',
      'Rename playlist',
      'Change cover',
      'Delete playlist',
    );
  }
  return actions;
}

export default function PlaylistTab() {
  const db = useLibraryDatabase();
  const playlists = usePlaylists();
  const { songs, releaseById } = useMusicLocations();
  const { colors, rippleColor, dividerColor } = useMaterialTheme();
  const artworkBySongId = useMemo(
    () =>
      new Map(
        songs.map(song => [
          song.id,
          releaseById.get(song.releaseId)?.artworkUri ?? null,
        ]),
      ),
    [songs, releaseById],
  );
  const renderSeparator = useRowSeparator(dividerColor, ROW_SEPARATOR_INSET);
  const currentRoute = usePathname();
  const { queueEnqueue, queuePlayNext } = useAudioActions();
  const { currentUri } = useAudio();
  const [isCreating, setIsCreating] = useState(false);
  const [isDescending, setIsDescending] = useState(false);
  const [actionPlaylist, setActionPlaylist] = useState<PlaylistSummary | null>(
    null,
  );
  const [coverPlaylist, setCoverPlaylist] = useState<PlaylistSummary | null>(
    null,
  );
  const [renamingPlaylist, setRenamingPlaylist] =
    useState<PlaylistSummary | null>(null);
  const [pickerSongIds, setPickerSongIds] = useState<readonly string[] | null>(
    null,
  );
  const [snackbar, setSnackbar] = useState<SnackbarMessage | null>(null);
  const [pinnedHeight, setPinnedHeight] = useState(DENSE_ROW_HEIGHT + 64);
  const songsById = useMemo(
    () => new Map(songs.map(song => [song.id, song])),
    [songs],
  );
  const actionSongIds = usePlaylistSongIds(actionPlaylist?.id ?? '');
  const actionSongs = useMemo(
    () =>
      actionSongIds.flatMap(songId => {
        const song = songsById.get(songId);
        return song ? [song] : [];
      }),
    [actionSongIds, songsById],
  );
  const coverPlaylistSongIds = usePlaylistSongIds(coverPlaylist?.id ?? '');
  const coverPlaylistSongs = useMemo(
    () =>
      coverPlaylistSongIds.flatMap(songId => {
        const song = songsById.get(songId);
        if (!song) return [];
        return [
          {
            id: song.id,
            title: song.title,
            artworkUri: releaseById.get(song.releaseId)?.artworkUri ?? null,
          },
        ];
      }),
    [coverPlaylistSongIds, songsById, releaseById],
  );
  const pinnedPlaylists = useMemo(
    () =>
      [...playlists]
        .filter(playlist => playlist.isFavorites || playlist.pinned)
        .sort(
          (a, b) =>
            Number(b.isFavorites) - Number(a.isFavorites) ||
            nameCollator.compare(a.title, b.title),
        ),
    [playlists],
  );
  const sortedPlaylists = useMemo(
    () =>
      [...playlists]
        .filter(playlist => !playlist.isFavorites && !playlist.pinned)
        .sort(
          (a, b) =>
            (isDescending ? -1 : 1) * nameCollator.compare(a.title, b.title),
        ),
    [playlists, isDescending],
  );
  const userPlaylistCount = useMemo(
    () => playlists.filter(playlist => !playlist.isFavorites).length,
    [playlists],
  );

  const openPlaylist = (playlistId: string) => {
    // The dev server regenerates the typed-routes file. The cast keeps
    // tsc green until then.
    router.push({
      pathname: '/playlists/[id]',
      params: { id: playlistId },
    } as never);
  };

  const confirmDelete = (playlist: PlaylistSummary) => {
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
                setSnackbar({
                  id: Date.now(),
                  text: deleted
                    ? `Deleted ${playlist.title}`
                    : 'Playlist not found',
                });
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

  const renderPlaylistRow = (
    playlist: PlaylistSummary,
    onLayout?: ComponentProps<typeof Row>['onLayout'],
  ) => (
    <Row
      dense
      title={playlist.title}
      subtitle={songLabel(playlist.songCount)}
      artworkUri={
        playlist.coverArtworkSongId
          ? (artworkBySongId.get(playlist.coverArtworkSongId) ?? null)
          : null
      }
      coverIcon={playlist.coverIcon}
      coverColor={playlist.coverColor}
      icon={QUEUE_ICON}
      iconColor={colors.onSurfaceVariant}
      rippleColor={rippleColor}
      onPress={() => openPlaylist(playlist.id)}
      onLongPress={() => setActionPlaylist(playlist)}
      showChevron
      onLayout={onLayout}
    />
  );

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
              Playlists
            </Text>
            <View className="flex-1" />
            <TabMenuButton />
          </View>
        }
        label={`${playlists.length} ${
          playlists.length === 1 ? 'playlist' : 'playlists'
        }`}
        actions={
          <>
            <FilterDropdown
              label={SORT_OPTIONS[isDescending ? 1 : 0] ?? ''}
              options={SORT_OPTIONS}
              selectedIndex={isDescending ? 1 : 0}
              onSelect={index => setIsDescending(index === 1)}
              accessibilityLabel={`Sort playlists, ${SORT_OPTIONS[isDescending ? 1 : 0]}`}
              icon={SORT_ICON}
            />
            <IconButton
              icon={PLUS_ICON}
              accessibilityLabel="New playlist"
              onPress={() => setIsCreating(true)}
              size={40}
            />
          </>
        }
      >
        {({ listMaxHeight, rowPitch, onRowLayout }) => {
          const hasPinned = pinnedPlaylists.length > 0;
          const listHeight =
            listMaxHeight !== undefined
              ? Math.max(0, listMaxHeight - (hasPinned ? pinnedHeight : 0))
              : undefined;
          return (
            <>
              {hasPinned ? (
                <View
                  onLayout={event =>
                    setPinnedHeight(event.nativeEvent.layout.height)
                  }
                >
                  <Row
                    dense
                    title="Discover"
                    subtitle="Recommendations and wishlist"
                    icon={DISCOVER_ICON}
                    iconColor={colors.onSurfaceVariant}
                    rippleColor={rippleColor}
                    onPress={() => router.push('/playlists/discover' as never)}
                    showChevron
                  />
                  <View className="h-8 justify-center px-4">
                    <Text className="text-label-medium font-medium text-on-surface-variant">
                      Pinned
                    </Text>
                  </View>
                  {pinnedPlaylists.map((playlist, index) => (
                    <Fragment key={playlist.id}>
                      {index > 0 ? renderSeparator() : null}
                      {renderPlaylistRow(
                        playlist,
                        index === 0 ? onRowLayout : undefined,
                      )}
                    </Fragment>
                  ))}
                  <View className="h-8 justify-center px-4">
                    <Text className="text-label-medium font-medium text-on-surface-variant">
                      Your playlists
                    </Text>
                  </View>
                </View>
              ) : null}
              <FlatList
                {...LIBRARY_LIST_PROPS}
                getItemLayout={fixedItemLayout(rowPitch)}
                data={sortedPlaylists}
                keyExtractor={playlist => playlist.id}
                ItemSeparatorComponent={renderSeparator}
                style={
                  listHeight !== undefined
                    ? { maxHeight: listHeight }
                    : undefined
                }
                contentContainerStyle={{ paddingBottom: spacing.sm }}
                ListEmptyComponent={
                  <View className="px-4 pt-2">
                    <Text className="text-body-large font-medium text-on-surface">
                      {userPlaylistCount === 0
                        ? 'No playlists yet'
                        : 'All playlists are pinned'}
                    </Text>
                    <PressableScale
                      accessibilityRole="button"
                      accessibilityLabel="Create playlist"
                      onPress={() => setIsCreating(true)}
                      className="mt-3 h-12 flex-row items-center self-start rounded-md3-full bg-primary px-5"
                    >
                      <Text className="text-label-large font-semibold text-on-primary">
                        Create playlist
                      </Text>
                    </PressableScale>
                  </View>
                }
                renderItem={({ item: playlist, index }) =>
                  renderPlaylistRow(
                    playlist,
                    !hasPinned && index === 0 ? onRowLayout : undefined,
                  )
                }
              />
            </>
          );
        }}
      </ListCard>

      <ActionSheet
        visible={actionPlaylist !== null}
        title={actionPlaylist?.title}
        message={
          actionPlaylist ? songLabel(actionPlaylist.songCount) : undefined
        }
        options={playlistActions(actionPlaylist)}
        onSelect={index => {
          const playlist = actionPlaylist;
          const action = playlistActions(playlist)[index];
          setActionPlaylist(null);
          if (!playlist || !action) return;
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
            setPickerSongIds(actionSongIds);
            return;
          }
          if (action === 'Pin playlist' || action === 'Unpin playlist') {
            const pinned = action === 'Pin playlist';
            void (async () => {
              try {
                const updated = await setPlaylistPinned(
                  db,
                  playlist.id,
                  pinned,
                );
                setSnackbar({
                  id: Date.now(),
                  text: updated
                    ? `${pinned ? 'Pinned' : 'Unpinned'} ${playlist.title}`
                    : 'Playlist not found',
                });
              } catch (error) {
                console.warn('[Playlists] Could not update pin', error);
                setSnackbar({
                  id: Date.now(),
                  text: pinned
                    ? 'Could not pin playlist'
                    : 'Could not unpin playlist',
                });
              }
            })();
            return;
          }
          if (action === 'Rename playlist') setRenamingPlaylist(playlist);
          else if (action === 'Change cover') setCoverPlaylist(playlist);
          else if (action === 'Delete playlist') confirmDelete(playlist);
        }}
        onCancel={() => setActionPlaylist(null)}
      />

      <PlaylistPicker
        visible={pickerSongIds !== null}
        songIds={pickerSongIds}
        onClose={() => setPickerSongIds(null)}
        onResult={text => setSnackbar({ id: Date.now(), text })}
      />

      <PlaylistCoverDialog
        visible={coverPlaylist !== null}
        playlist={coverPlaylist}
        artworkUri={
          coverPlaylist?.coverArtworkSongId
            ? (artworkBySongId.get(coverPlaylist.coverArtworkSongId) ?? null)
            : null
        }
        coverSongs={coverPlaylistSongs}
        onClose={() => setCoverPlaylist(null)}
        onResult={text => setSnackbar({ id: Date.now(), text })}
      />

      <PlaylistNameDialog
        visible={isCreating || renamingPlaylist !== null}
        playlist={
          renamingPlaylist
            ? { id: renamingPlaylist.id, title: renamingPlaylist.title }
            : null
        }
        onClose={() => {
          setIsCreating(false);
          setRenamingPlaylist(null);
        }}
        onSaved={title =>
          setSnackbar({
            id: Date.now(),
            text: renamingPlaylist ? `Renamed to ${title}` : `Created ${title}`,
          })
        }
      />
      <Snackbar message={snackbar} onDismiss={() => setSnackbar(null)} />
    </TabScreen>
  );
}
