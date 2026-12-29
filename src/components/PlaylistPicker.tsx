import { addSongToPlaylist, createPlaylist } from '@/db/library';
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
  songId: string | null;
  onClose: () => void;
  /** Called with the transient message to show once the dialog is done. */
  onResult: (message: string) => void;
};

const songLabel = (count: number) =>
  count === 1 ? '1 song' : `${count} songs`;

/** Centered picker for adding one song to a playlist, creating one if needed. */
export function PlaylistPicker({
  visible,
  songId,
  onClose,
  onResult,
}: PlaylistPickerProps) {
  const db = useLibraryDatabase();
  const playlists = usePlaylists();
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
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;

    setMode('list');
    setName('');
    setIsBusy(false);
  }, [visible]);

  const finish = (message: string) => {
    onResult(message);
    onClose();
  };

  const addTo = async (playlist: PlaylistSummary) => {
    if (!songId || isBusy) return;

    setIsBusy(true);
    try {
      const added = await addSongToPlaylist(db, songId, playlist.id);
      finish(
        added ? `Added to ${playlist.title}` : `Already in ${playlist.title}`,
      );
    } catch (error) {
      console.warn('[Playlists] Could not add song', error);
      finish('Could not add to playlist');
    }
  };

  const createAndAdd = async () => {
    const title = name.trim();
    if (!songId || !title || isBusy) return;

    setIsBusy(true);
    try {
      const playlistId = await createPlaylist(db, title);
      const added = await addSongToPlaylist(db, songId, playlistId);
      finish(added ? `Added to ${title}` : `Already in ${title}`);
    } catch (error) {
      console.warn('[Playlists] Could not create playlist', error);
      finish('Could not create playlist');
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
            onChangeText={setName}
            accessibilityLabel="Playlist name"
            placeholder="Playlist name"
            autoFocus
            maxLength={80}
            returnKeyType="done"
            onSubmitEditing={() => void createAndAdd()}
          />

          <View className="mt-5 flex-row justify-end gap-2">
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="Back to playlists"
              onPress={() => setMode('list')}
              android_ripple={{ color: rippleColor, borderless: true }}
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
                disabled={isBusy || !songId}
                onPress={() => void addTo(playlist)}
                android_ripple={{ color: rippleColor }}
                className="min-h-14 flex-row items-center gap-3 px-6 py-3"
              >
                <PlaylistCover
                  iconKey={playlist.coverIcon}
                  colorKey={playlist.coverColor}
                  artworkUri={
                    playlist.firstSongId
                      ? (artworkBySongId.get(playlist.firstSongId) ?? null)
                      : null
                  }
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
