import { createPlaylist } from '@/db/library';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import { useLibraryDatabase } from '@/hooks/usePlaylists';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { CenteredDialog } from './CenteredDialog';
import { PressableScale } from './PressableScale';
import { TextField } from './TextField';

type CreatePlaylistDialogProps = {
  visible: boolean;
  onClose: () => void;
  /** Called with the title that was created or matched. */
  onCreated: (title: string) => void;
};

export function CreatePlaylistDialog({
  visible,
  onClose,
  onCreated,
}: CreatePlaylistDialogProps) {
  const db = useLibraryDatabase();
  const { rippleColor } = useMaterialTheme();
  const [name, setName] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;

    setName('');
    setIsBusy(false);
    setError(null);
  }, [visible]);

  const create = async () => {
    const title = name.trim();
    if (!title || isBusy) return;

    setIsBusy(true);
    try {
      await createPlaylist(db, title);
      onCreated(title);
      onClose();
    } catch (cause) {
      console.warn('[Playlists] Could not create playlist', cause);
      setError('Could not create the playlist');
      setIsBusy(false);
    }
  };

  const createDisabled = !name.trim() || isBusy;

  return (
    <CenteredDialog visible={visible} title="New playlist" onClose={onClose}>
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
          onSubmitEditing={() => void create()}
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
            accessibilityLabel="Create playlist"
            disabled={createDisabled}
            accessibilityState={{ disabled: createDisabled }}
            onPress={() => void create()}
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
    </CenteredDialog>
  );
}
