import { ConsentDialog } from '@/components/ConsentDialog';
import { PressableScale } from '@/components/PressableScale';
import { getPrivateDatabase } from '@/db/privateDb';
import * as schema from '@/db/schema';
import { useFavorites } from '@/hooks/useFavorites';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import useMusicLocations from '@/hooks/useMusicLocation';
import { useLibraryDatabase } from '@/hooks/usePlaylists';
import { useRestoreFavorites } from '@/hooks/useRestoreFavorites';
import {
  type Backup,
  count,
  importMessage,
  parseBackup,
  readListening,
  readWaitingFavorites,
  restoreListening,
} from '@/lib/backup/backup';
import { resetSessionPlayStats } from '@/lib/playStats';
import { EXPORT_WARNING_PARAGRAPHS } from '@/lib/privacyNotices';
import { eq } from 'drizzle-orm';
import { Directory, File } from 'expo-file-system';
import { useState } from 'react';
import { Text, View } from 'react-native';

/** Saves Favorites and listening data to a file, and reads it back. */
export function BackupButtons() {
  const db = useLibraryDatabase();
  const { reloadLibrary } = useMusicLocations();
  const { library, playlistId, restore: addFavorites } = useRestoreFavorites();
  const { rippleColor } = useMaterialTheme();
  const [warning, setWarning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  /** Cancelling a system picker is not a failure. */
  const run = async (work: () => Promise<string | null>, failed: string) => {
    setBusy(true);
    setMessage(null);
    try {
      setMessage(await work());
    } catch (error) {
      if (!/cancel/i.test(String(error))) setMessage(failed);
    } finally {
      setBusy(false);
    }
  };

  const save = () =>
    run(async () => {
      const folder = await Directory.pickDirectoryAsync();
      const rows = await db
        .select({
          songId: schema.songPlaylists.songId,
          addedAt: schema.songPlaylists.addedAt,
        })
        .from(schema.songPlaylists)
        .where(eq(schema.songPlaylists.playlistId, playlistId ?? ''));
      const addedAt = new Map(rows.map(row => [row.songId, row.addedAt]));
      const backup: Backup = {
        app: 'zest-music',
        version: 1,
        exportedAt: Date.now(),
        // Waiting favorites go too, so saving again does not drop them.
        favorites: library
          .filter(song => addedAt.has(song.songId))
          .map(({ songId, artists, ...song }) => ({
            ...song,
            artists: [...artists],
            addedAt: addedAt.get(songId) ?? null,
          }))
          .concat(readWaitingFavorites(getPrivateDatabase())),
        ...readListening(getPrivateDatabase()),
      };
      const day = new Date().toISOString().slice(0, 10);
      const file = folder.createFile(
        `zest-music-backup-${day}.json`,
        'application/json',
      );
      await file.write(JSON.stringify(backup));
      return `Saved ${count(backup.favorites.length, 'favorite')} and ${count(backup.plays.length, 'play')}.`;
    }, 'Could not save the file.');

  const restore = () =>
    run(async () => {
      const picked = await File.pickFileAsync();
      if (picked.canceled) return null;
      const backup = parseBackup(await picked.result.text());
      if (!backup) return 'That is not a Zest Music backup.';
      if (!playlistId) return 'Favorites are not ready. Try again.';

      const plays = restoreListening(getPrivateDatabase(), backup);
      const { added, waiting } = await addFavorites(backup.favorites);
      resetSessionPlayStats();
      await reloadLibrary();
      return importMessage({
        libraryEmpty: library.length === 0,
        added,
        plays,
        waiting,
      });
    }, 'Could not import the file.');

  const button = (label: string, onPress: () => void) => (
    <View className="mt-3 overflow-hidden rounded-md3-full">
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: busy, busy }}
        disabled={busy}
        onPress={onPress}
        android_ripple={{ color: rippleColor }}
        className="min-h-12 w-full items-center justify-center rounded-md3-full bg-surface-container-high px-5"
      >
        <Text className="text-label-large font-semibold text-primary">
          {label}
        </Text>
      </PressableScale>
    </View>
  );

  return (
    <View>
      {button('Export to file', () => setWarning(true))}
      {button('Import from file', () => void restore())}
      {message ? (
        <Text
          accessibilityLiveRegion="polite"
          className="mt-2 px-1 text-body-medium text-on-surface-variant"
        >
          {message}
        </Text>
      ) : null}
      <ConsentDialog
        visible={warning}
        title="Export to file?"
        paragraphs={EXPORT_WARNING_PARAGRAPHS}
        cancelLabel="Cancel"
        confirmLabel="Export"
        onClose={() => setWarning(false)}
        onConfirm={() => {
          setWarning(false);
          void save();
        }}
      />
    </View>
  );
}
