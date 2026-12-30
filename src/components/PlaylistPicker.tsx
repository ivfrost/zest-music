import { addSongsToPlaylist, createPlaylist } from '@/db/library';
import { useFavorites } from '@/hooks/useFavorites';
import { useFavoriteSync } from '@/hooks/useListenBrainz';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import useMusicLocations from '@/hooks/useMusicLocation';
import {
  type PlaylistSummary,
  useLibraryDatabase,
  usePlaylists,
} from '@/hooks/usePlaylists';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { CenteredDialog } from './CenteredDialog';
import { PlaylistCover } from './PlaylistCover';
import { PressableScale } from './PressableScale';
import { TextField } from './TextField';

type PlaylistPickerProps = {
  visible: boolean;
  songIds: readonly string[] | null;
  onClose: () => void;
  /** Called with the transient message to show once the dialog is done. */
  onResult: (message: string) => void;
};

const songLabel = (count: number) =>
  count === 1 ? '1 song' : `${count} songs`;

function addResultMessage(added: number, total: number, title: string) {
  if (total <= 1)
    return added > 0 ? `Added to ${title}` : `Already in ${title}`;
  if (added === total) return `Added ${total} songs to ${title}`;
  if (added === 0) return `Already in ${title}`;
  return `Added ${added} of ${total} songs to ${title}`;
}

/** Centered picker for adding songs to a playlist, creating one if needed. */
export function PlaylistPicker({
  visible,
  songIds,
  onClose,
  onResult,
}: PlaylistPickerProps) {
  const db = useLibraryDatabase();
  const playlists = usePlaylists();
  const { noteFavoriteChange } = useFavoriteSync();
  const { songIds: favoriteIds } = useFavorites();
  const { songs, releaseById } = useMusicLocations();
  const { colors, rippleColor } = useMaterialTheme();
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
  const [mode, setMode] = useState<'list' | 'create'>('list');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;

    setMode('list');
    setName('');
    setError(null);
    setIsBusy(false);
  }, [visible]);

  const finish = (message: string) => {
    onResult(message);
    onClose();
  };

  const songsToAdd = songIds ?? [];
  const canAdd = songsToAdd.length > 0;

  const addTo = async (playlist: PlaylistSummary) => {
    if (!canAdd || isBusy) return;

    setIsBusy(true);
    try {
      const added = await addSongsToPlaylist(db, songsToAdd, playlist.id);
      finish(addResultMessage(added, songsToAdd.length, playlist.title));
      if (playlist.isFavorites) {
        // Songs already in Favorites are not a change, so they are not sent.
        noteFavoriteChange(
          songsToAdd.filter(id => !favoriteIds.has(id)),
          true,
        );
      }
    } catch (error) {
      console.warn('[Playlists] Could not add song', error);
      finish('Could not add to playlist');
    }
  };

  const createAndAdd = async () => {
    const title = name.trim();
    if (!canAdd || !title || isBusy) return;

    setIsBusy(true);
    try {
      const result = await createPlaylist(db, title);
      if (result.status === 'duplicate') {
        setError('A playlist with that name already exists');
        setIsBusy(false);
        return;
      }
      const added = await addSongsToPlaylist(db, songsToAdd, result.id);
      finish(addResultMessage(added, songsToAdd.length, title));
    } catch (error) {
      console.warn('[Playlists] Could not create playlist', error);
      setError('Could not create playlist');
      setIsBusy(false);
    }
  };

  const createDisabled = !name.trim() || isBusy;

  return (
    <CenteredDialog
      visible={visible}
      title={mode === 'create' ? 'New playlist' : 'Add to playlist'}
      onClose={onClose}
    >
      {mode === 'create' ? (
        <View className="px-6 pb-6">
          <TextField
            value={name}
            onChangeText={text => {
              setName(text);
              if (error) setError(null);
            }}
            accessibilityLabel="Playlist name"
            placeholder="Playlist name"
            autoFocus
            maxLength={80}
            returnKeyType="done"
            onSubmitEditing={() => void createAndAdd()}
            error={error}
          />

          <View className="mt-5 flex-row justify-end gap-2">
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="Back to playlists"
              onPress={() => setMode('list')}
              android_ripple={{ color: rippleColor }}
              className="min-h-12 items-center justify-center rounded-md3-full px-4"
            >
              <Text className="text-label-large font-semibold text-primary">
                Cancel
              </Text>
            </PressableScale>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="Create playlist"
              disabled={createDisabled}
              accessibilityState={{ disabled: createDisabled }}
              onPress={() => void createAndAdd()}
              android_ripple={{ color: rippleColor }}
              className="min-h-12 items-center justify-center overflow-hidden rounded-md3-full bg-primary px-5"
              style={{ opacity: createDisabled ? 0.38 : 1 }}
            >
              <Text className="text-label-large font-semibold text-on-primary">
                Create
              </Text>
            </PressableScale>
          </View>
        </View>
      ) : (
        <ScrollView
          style={{ flexGrow: 0, flexShrink: 1 }}
          keyboardShouldPersistTaps="handled"
        >
          {playlists.length === 0 ? (
            <Text className="px-6 pb-3 text-body-medium text-on-surface-variant">
              No playlists yet
            </Text>
          ) : (
            playlists.map(playlist => (
              <Pressable
                key={playlist.id}
                accessibilityRole="button"
                accessibilityLabel={`${playlist.title}, ${songLabel(playlist.songCount)}`}
                disabled={isBusy || !canAdd}
                onPress={() => void addTo(playlist)}
                android_ripple={{ color: rippleColor }}
                className="min-h-14 flex-row items-center gap-3 px-6 py-3"
              >
                <PlaylistCover
                  iconKey={playlist.coverIcon}
                  colorKey={playlist.coverColor}
                  artworkUri={
                    playlist.coverArtworkSongId
                      ? (artworkBySongId.get(playlist.coverArtworkSongId) ??
                        null)
                      : null
                  }
                  fallback={playlist.coverFallback}
                  size={40}
                />
                <View className="flex-1">
                  <Text
                    numberOfLines={1}
                    className="text-body-large font-medium text-on-surface"
                  >
                    {playlist.title}
                  </Text>
                  <Text className="mt-0.5 text-body-medium text-on-surface-variant">
                    {songLabel(playlist.songCount)}
                  </Text>
                </View>
              </Pressable>
            ))
          )}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="New playlist"
            disabled={isBusy}
            onPress={() => setMode('create')}
            android_ripple={{ color: rippleColor }}
            className="mt-1 px-6 py-4"
            style={{
              borderTopWidth: 1,
              borderTopColor: colors.outlineVariant,
            }}
          >
            <Text className="text-body-large font-semibold text-primary">
              New playlist
            </Text>
          </Pressable>
        </ScrollView>
      )}
    </CenteredDialog>
  );
}
