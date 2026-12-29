import type { Artist } from '@/types/artists';
import type { Song } from '@/types/songs';

/** Songs that belong to the artist through one of their releases. */
export function artistSongs(songs: readonly Song[], artist: Artist): Song[] {
  const releaseIds = new Set(artist.releaseIds);
  return songs.filter(song => releaseIds.has(song.releaseId));
}
