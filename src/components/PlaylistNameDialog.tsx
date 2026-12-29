import { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { createPlaylist, renamePlaylist } from '@/db/library';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import { useLibraryDatabase } from '@/hooks/usePlaylists';
import { CenteredDialog } from './CenteredDialog';

type PlaylistNameDialogProps = {
  visible: boolean;
  onClose: () => void;
  /** Renames this playlist when set; otherwise creates a new one. */
  playlist?: { id: string; title: string } | null;
  /** Called with the created or renamed title. */
  onSaved: (title: string) => void;
};

export function PlaylistNameDialog({
  visible,
  onClose,
  playlist,
  onSaved,
}: PlaylistNameDialogProps) {
  const db = useLibraryDatabase();
  const { colors, rippleColor } = useMaterialTheme();
  const [name, setName] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isRenaming = Boolean(playlist);

  useEffect(() => {
    if (!visible) return;

    setName(playlist?.title ?? '');
    setIsBusy(false);
    setError(null);
  }, [visible, playlist?.id, playlist?.title]);

  const save = async () => {
    const title = name.trim();
    if (!title || isBusy) return;

    setIsBusy(true);
    try {
      if (playlist) {
        const result = await renamePlaylist(db, playlist.id, title);
        if (result === 'duplicate') {
          setError('A playlist with that name already exists');
          setIsBusy(false);
          return;
        }
        if (result === 'missing') {
          setError('Playlist not found');
          setIsBusy(false);
          return;
        }
      } else {
        await createPlaylist(db, title);
      }
      onSaved(title);
      onClose();
    } catch (cause) {
      console.warn('[Playlists] Could not save playlist', cause);
      setError(
        isRenaming
          ? 'Could not rename the playlist'
          : 'Could not create the playlist',
      );
      setIsBusy(false);
    }
  };

  return (
    <CenteredDialog
      visible={visible}
      title={isRenaming ? 'Rename playlist' : 'New playlist'}
      onClose={onClose}
    >
      <View className="px-5 pb-5">
        <TextInput
          value={name}
          onChangeText={text => {
            setName(text);
            if (error) setError(null);
          }}
          accessibilityLabel="Playlist name"
          placeholder="Playlist name"
          placeholderTextColor={colors.onSurfaceVariant}
          selectionColor={colors.primary}
          autoFocus
          maxLength={80}
          returnKeyType="done"
          onSubmitEditing={() => void save()}
          className="rounded-md3-sm bg-surface-container px-4 py-3 text-body-large"
          style={{ color: colors.onSurface }}
        />

        {error ? (
          <Text className="mt-2 text-body-medium text-error">{error}</Text>
        ) : null}

        <View className="mt-4 flex-row justify-end gap-2">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cancel"
            onPress={onClose}
            android_ripple={{ color: rippleColor, borderless: true }}
            style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
            className="min-h-12 items-center justify-center rounded-md3-full px-4"
          >
            <Text className="text-label-large text-primary">Cancel</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              isRenaming ? 'Rename playlist' : 'Create playlist'
            }
            disabled={!name.trim() || isBusy}
            accessibilityState={{ disabled: !name.trim() || isBusy }}
            onPress={() => void save()}
            android_ripple={{ color: rippleColor, borderless: true }}
            className="min-h-12 items-center justify-center rounded-md3-full px-4"
            style={({ pressed }) => ({
              opacity: !name.trim() || isBusy ? 0.5 : pressed ? 0.7 : 1,
            })}
          >
            <Text className="text-label-large text-primary">
              {isRenaming ? 'Rename' : 'Create'}
            </Text>
          </Pressable>
        </View>
      </View>
    </CenteredDialog>
  );
}
