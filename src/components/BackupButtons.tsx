import { ConsentDialog } from '@/components/ConsentDialog';
import { PressableScale } from '@/components/PressableScale';
import { addSongToPlaylist } from '@/db/library';
import { getPrivateDatabase } from '@/db/privateDb';
import * as schema from '@/db/schema';
import { useFavorites } from '@/hooks/useFavorites';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import useMusicLocations from '@/hooks/useMusicLocation';
import { useLibraryDatabase } from '@/hooks/usePlaylists';
import {
  type Backup,
  parseBackup,
  planFavoriteRestore,
  readListening,
  restoreListening,
} from '@/lib/backup/backup';
import { resetSessionPlayStats } from '@/lib/playStats';
import { eq } from 'drizzle-orm';
import { Directory, File } from 'expo-file-system';
import { useState } from 'react';
import { Text, View } from 'react-native';

const WARNING = [
  'The file lists your Favorites and what you played, and when. It is not encrypted, so anyone who can open it can see that.',
  'It does not contain your ListenBrainz token or your music.',
] as const;

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** Saves Favorites and listening data to a file, and reads it back. */
export function BackupButtons() {
  const db = useLibraryDatabase();
  const { songs, artistNameById, reloadLibrary } = useMusicLocations();
  const { playlistId, songIds } = useFavorites();
  const { rippleColor } = useMaterialTheme();
  const [warning, setWarning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const library = () =>
    songs.map(song => ({
      songId: song.id,
      identityKey: song.identityKey ?? null,
      title: song.title,
      artists: song.artistIds.flatMap(id => artistNameById.get(id) ?? []),
      recordingMbid: song.musicBrainzRecordingId ?? null,
    }));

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
        favorites: library()
          .filter(song => addedAt.has(song.songId))
          .map(({ songId, artists, ...song }) => ({
            ...song,
            artists: [...artists],
            addedAt: addedAt.get(songId) ?? null,
          })),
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
      const plan = planFavoriteRestore(backup.favorites, library(), songIds);
      for (const { songId, addedAt } of plan.add) {
        await addSongToPlaylist(db, songId, playlistId, addedAt ?? Date.now());
      }
      resetSessionPlayStats();
      await reloadLibrary();
      const missing =
        plan.unmatched.length > 0
          ? ` Not in your library: ${count(plan.unmatched.length, 'favorite')}. Add the songs and import again.`
          : '';
      return plan.add.length === 0 && plays === 0
        ? `Everything in that file that matches your library is already here.${missing}`
        : `Added ${count(plan.add.length, 'favorite')} and ${count(plays, 'play')}.${missing}`;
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
        title="Export listening data?"
        paragraphs={WARNING}
        cancelLabel="Cancel"
        confirmLabel="Choose folder"
        onClose={() => setWarning(false)}
        onConfirm={() => {
          setWarning(false);
          void save();
        }}
      />
    </View>
  );
}
