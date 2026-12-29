import * as schema from '@/db/schema';
import { useLibraryDatabase } from '@/hooks/usePlaylists';
import { eq } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { useMemo } from 'react';

/** The built-in Favorites playlist id and the ids of the songs it contains. */
export function useFavorites() {
  const db = useLibraryDatabase();

  const { data: playlistRows } = useLiveQuery(
    db
      .select({ id: schema.playlists.id })
      .from(schema.playlists)
      .where(eq(schema.playlists.isFavorites, 1))
      .limit(1),
    [db],
  );
  const playlistId = playlistRows[0]?.id ?? null;

  const { data: favoriteRows } = useLiveQuery(
    db
      .select({ songId: schema.songPlaylists.songId })
      .from(schema.songPlaylists)
      .where(eq(schema.songPlaylists.playlistId, playlistId ?? '')),
    [db, playlistId],
  );

  const songIds = useMemo(
    () => new Set(favoriteRows.map(row => row.songId)),
    [favoriteRows],
  );

  return { playlistId, songIds };
}
