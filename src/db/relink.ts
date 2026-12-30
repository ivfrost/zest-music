import { type LibraryDatabase, getFavoritesPlaylistId } from '@/db/library';
import { archiveFavoriteEntries } from '@/db/privateDb';
import * as schema from '@/db/schema';
import { getPreferences } from '@/lib/preferences';
import { normalizeDiscNumber, normalizeTrackNumber } from '@/lib/trackIdentity';
import type { Song } from '@/types/songs';
import { eq } from 'drizzle-orm';

/**
 * Archives Favorites for songs that are about to be deleted so a re-added
 * folder can restore them. Call only for explicit folder removal or confirmed
 * file deletion — never for storage errors or partial scans. Never queues
 * unfavorite events. Skipped when "Forget favorites of removed songs" is on.
 */
export async function archiveFavoritesForSongs(
  db: LibraryDatabase,
  songs: readonly Song[],
): Promise<void> {
  if (songs.length === 0) return;
  if (getPreferences().forgetFavoritesOnRemoval) return;

  const playlistId = await getFavoritesPlaylistId(db);
  if (!playlistId) return;

  const favoriteRows = await db
    .select({ songId: schema.songPlaylists.songId })
    .from(schema.songPlaylists)
    .where(eq(schema.songPlaylists.playlistId, playlistId));
  const favoriteIds = new Set(favoriteRows.map(row => row.songId));

  const entries = songs
    .filter(song => favoriteIds.has(song.id) && Boolean(song.identityKey))
    .map(song => ({
      identityKey: song.identityKey,
      uri: song.uri,
      durationSeconds: song.duration,
      trackNumber: normalizeTrackNumber(song.trackNumber),
      discNumber: normalizeDiscNumber(song.discNumber),
    }));

  archiveFavoriteEntries(entries, Date.now());
}
