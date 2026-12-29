import { createPlaylist, renamePlaylist } from '@/db/library';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import { useLibraryDatabase } from '@/hooks/usePlaylists';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { CenteredDialog } from './CenteredDialog';
import { PressableScale } from './PressableScale';
import { TextField } from './TextField';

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
  const { rippleColor } = useMaterialTheme();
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

  const saveDisabled = !name.trim() || isBusy;

  return (
    <CenteredDialog
      visible={visible}
      title={isRenaming ? 'Rename playlist' : 'New playlist'}
      onClose={onClose}
    >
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
          onSubmitEditing={() => void save()}
          error={error}
        />

        <View className="mt-5 flex-row justify-end gap-2">
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="Cancel"
            onPress={onClose}
            android_ripple={{ color: rippleColor, borderless: true }}
            className="min-h-12 items-center justify-center rounded-md3-full px-4"
          >
            <Text className="text-label-large font-semibold text-primary">
              Cancel
            </Text>
          </PressableScale>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={
              isRenaming ? 'Rename playlist' : 'Create playlist'
            }
            disabled={saveDisabled}
            accessibilityState={{ disabled: saveDisabled }}
            onPress={() => void save()}
            android_ripple={{ color: rippleColor }}
            className="min-h-12 items-center justify-center overflow-hidden rounded-md3-full bg-primary px-5"
            style={{ opacity: saveDisabled ? 0.38 : 1 }}
          >
            <Text className="text-label-large font-semibold text-on-primary">
              {isRenaming ? 'Rename' : 'Create'}
            </Text>
          </PressableScale>
        </View>
      </View>
    </CenteredDialog>
  );
}
