import type { LibraryDatabase } from '@/db/library';
import * as schema from '@/db/schema';
import {
  type CoverChoice,
  chosenFavoritesCover,
  favoritesArtworkSongId,
} from '@/lib/favoritesCover';
import { desc, eq, sql } from 'drizzle-orm';
import { drizzle, useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { useSQLiteContext } from 'expo-sqlite';
import { useMemo } from 'react';

export interface PlaylistSummary {
  id: string;
  title: string;
  songCount: number;
  firstSongId: string | null;
  /** Song whose artwork supplies the automatic cover; null when empty. */
  coverArtworkSongId: string | null;
  /** Explicitly chosen cover song, if it is still in the playlist. */
  coverSongId: string | null;
  coverIcon: string | null;
  coverColor: string | null;
  /** Favorites only: shown when its artwork is missing or unreadable. */
  coverFallback: CoverChoice | null;
  isFavorites: boolean;
  pinned: boolean;
}

/** The provider's connection, wrapped once per connection for Drizzle. */
export function useLibraryDatabase(): LibraryDatabase {
  const sqlite = useSQLiteContext();
  return useMemo(() => drizzle(sqlite), [sqlite]);
}

/**
 * Playlists with their song counts, kept current through the connection's
 * change listener. Counts come from a second query on `song_playlists` because
 * `useLiveQuery` only subscribes to the query's first table.
 */
export function usePlaylists(): PlaylistSummary[] {
  const db = useLibraryDatabase();

  const { data: playlists } = useLiveQuery(
    db
      .select({
        id: schema.playlists.id,
        title: schema.playlists.title,
        coverIcon: schema.playlists.coverIcon,
        coverColor: schema.playlists.coverColor,
        coverSongId: schema.playlists.coverSongId,
        isFavorites: schema.playlists.isFavorites,
        pinned: schema.playlists.pinned,
      })
      .from(schema.playlists)
      .orderBy(desc(schema.playlists.isFavorites), schema.playlists.title),
    [db],
  );

  const { data: memberships } = useLiveQuery(
    db
      .select({
        playlistId: schema.songPlaylists.playlistId,
        songId: schema.songPlaylists.songId,
      })
      .from(schema.songPlaylists)
      .orderBy(
        schema.songPlaylists.playlistId,
        schema.songPlaylists.position,
        sql`rowid`,
      ),
    [db],
  );

  return useMemo(() => {
    const counts = new Map<string, number>();
    const firstSongIds = new Map<string, string>();
    const memberSongIds = new Map<string, Set<string>>();
    for (const row of memberships) {
      counts.set(row.playlistId, (counts.get(row.playlistId) ?? 0) + 1);
      if (!firstSongIds.has(row.playlistId)) {
        firstSongIds.set(row.playlistId, row.songId);
      }
      let members = memberSongIds.get(row.playlistId);
      if (!members) {
        members = new Set();
        memberSongIds.set(row.playlistId, members);
      }
      members.add(row.songId);
    }

    return playlists.map(playlist => {
      const firstSongId = firstSongIds.get(playlist.id) ?? null;
      const coverSongId =
        playlist.coverSongId &&
        memberSongIds.get(playlist.id)?.has(playlist.coverSongId)
          ? playlist.coverSongId
          : null;
      return {
        ...playlist,
        isFavorites: playlist.isFavorites === 1,
        pinned: playlist.pinned === 1,
        songCount: counts.get(playlist.id) ?? 0,
        firstSongId,
        coverSongId,
        coverArtworkSongId:
          playlist.isFavorites === 1
            ? favoritesArtworkSongId(
                playlist.coverSongId,
                firstSongId,
                songId => memberSongIds.get(playlist.id)?.has(songId) ?? false,
              )
            : (coverSongId ?? firstSongId),
        coverFallback:
          playlist.isFavorites === 1
            ? chosenFavoritesCover(playlist.coverIcon, playlist.coverColor)
            : null,
      };
    });
  }, [playlists, memberships]);
}

/** Song ids in a playlist, in their saved order. */
export function usePlaylistSongIds(playlistId: string): string[] {
  const db = useLibraryDatabase();

  const { data } = useLiveQuery(
    db
      .select({ songId: schema.songPlaylists.songId })
      .from(schema.songPlaylists)
      .where(eq(schema.songPlaylists.playlistId, playlistId))
      .orderBy(schema.songPlaylists.position, sql`rowid`),
    [db, playlistId],
  );

  return useMemo(() => data.map(row => row.songId), [data]);
}
