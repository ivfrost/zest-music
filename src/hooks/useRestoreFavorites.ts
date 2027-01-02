import { addSongToPlaylist } from '@/db/library';
import { getPrivateDatabase } from '@/db/privateDb';
import { useFavorites } from '@/hooks/useFavorites';
import useMusicLocations from '@/hooks/useMusicLocation';
import { useLibraryDatabase } from '@/hooks/usePlaylists';
import {
  type BackupFavorite,
  type LibrarySong,
  restoreFavorites,
} from '@/lib/backup/backup';
import { useCallback, useMemo } from 'react';

/** Puts backed-up favorites into Favorites as their songs are found. */
export function useRestoreFavorites() {
  const db = useLibraryDatabase();
  const { songs, artistNameById } = useMusicLocations();
  const { playlistId, songIds } = useFavorites();

  const library = useMemo(
    (): LibrarySong[] =>
      songs.map(song => ({
        songId: song.id,
        identityKey: song.identityKey ?? null,
        title: song.title,
        artists: song.artistIds.flatMap(id => artistNameById.get(id) ?? []),
        recordingMbid: song.musicBrainzRecordingId ?? null,
      })),
    [songs, artistNameById],
  );

  const restore = useCallback(
    async (incoming: readonly BackupFavorite[]) => {
      if (!playlistId) throw new Error('Favorites are not ready');
      return restoreFavorites(
        getPrivateDatabase(),
        incoming,
        library,
        songIds,
        (songId, addedAt) =>
          addSongToPlaylist(db, songId, playlistId, addedAt ?? Date.now()),
      );
    },
    [db, library, playlistId, songIds],
  );

  return { library, playlistId, restore };
}
