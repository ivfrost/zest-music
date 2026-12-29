import { ActionSheet } from '@/components/ActionSheet';
import { FilterDropdown, SORT_ICON } from '@/components/FilterDropdown';
import { IconButton } from '@/components/IconButton';
import { ListCard } from '@/components/ListCard';
import { PlaylistCoverDialog } from '@/components/PlaylistCoverDialog';
import { PlaylistNameDialog } from '@/components/PlaylistNameDialog';
import { PressableScale } from '@/components/PressableScale';
import { ROW_SEPARATOR_INSET, Row } from '@/components/Row';
import { useRowSeparator } from '@/components/RowSeparator';
import { Snackbar, type SnackbarMessage } from '@/components/Snackbar';
import { TabMenuButton } from '@/components/TabMenuButton';
import { TabScreen } from '@/components/TabScreen';
import { deletePlaylist } from '@/db/library';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import useMusicLocations from '@/hooks/useMusicLocation';
import {
  type PlaylistSummary,
  useLibraryDatabase,
  usePlaylists,
} from '@/hooks/usePlaylists';
import { nameCollator } from '@/lib/collator';
import { LIBRARY_LIST_PROPS, fixedItemLayout } from '@/lib/listVirtualization';
import { spacing } from '@/theme';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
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

const songLabel = (count: number) =>
  count === 1 ? '1 song' : `${count} songs`;

const SORT_OPTIONS = ['Name A–Z', 'Name Z–A'];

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
  const [snackbar, setSnackbar] = useState<SnackbarMessage | null>(null);
  const sortedPlaylists = useMemo(
    () =>
      [...playlists].sort(
        (a, b) =>
          Number(b.isFavorites) - Number(a.isFavorites) ||
          (isDescending ? -1 : 1) * nameCollator.compare(a.title, b.title),
      ),
    [playlists, isDescending],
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
        {({ listMaxHeight, rowPitch, onRowLayout }) => (
          <FlatList
            {...LIBRARY_LIST_PROPS}
            getItemLayout={fixedItemLayout(rowPitch)}
            data={sortedPlaylists}
            keyExtractor={playlist => playlist.id}
            ItemSeparatorComponent={renderSeparator}
            style={{ maxHeight: listMaxHeight }}
            contentContainerStyle={{ paddingBottom: spacing.sm }}
            ListEmptyComponent={
              <View className="px-4 pt-2">
                <Text className="text-body-large font-medium text-on-surface">
                  No playlists yet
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
            renderItem={({ item: playlist, index }) => (
              <Row
                dense
                title={playlist.title}
                subtitle={songLabel(playlist.songCount)}
                artworkUri={
                  playlist.firstSongId
                    ? (artworkBySongId.get(playlist.firstSongId) ?? null)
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
                onLayout={index === 0 ? onRowLayout : undefined}
              />
            )}
          />
        )}
      </ListCard>

      <ActionSheet
        visible={actionPlaylist !== null}
        title={actionPlaylist?.title}
        message={
          actionPlaylist ? songLabel(actionPlaylist.songCount) : undefined
        }
        options={
          actionPlaylist?.isFavorites
            ? ['Change cover']
            : ['Rename playlist', 'Change cover', 'Delete playlist']
        }
        onSelect={index => {
          const playlist = actionPlaylist;
          setActionPlaylist(null);
          if (!playlist) return;
          if (playlist.isFavorites) {
            setCoverPlaylist(playlist);
            return;
          }
          if (index === 0) setRenamingPlaylist(playlist);
          else if (index === 1) setCoverPlaylist(playlist);
          else confirmDelete(playlist);
        }}
        onCancel={() => setActionPlaylist(null)}
      />

      <PlaylistCoverDialog
        visible={coverPlaylist !== null}
        playlist={coverPlaylist}
        artworkUri={
          coverPlaylist?.firstSongId
            ? (artworkBySongId.get(coverPlaylist.firstSongId) ?? null)
            : null
        }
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
