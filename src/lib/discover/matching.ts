import { normalizeIdentityText } from '@/lib/trackIdentity';

export type LibraryEntry = {
  songId: string;
  title: string;
  artists: readonly string[];
  recordingMbid: string | null;
};

export type Matchable = {
  recordingMbid: string;
  title: string;
  artist: string;
  firstArtist: string | null;
};

const key = (artist: string, title: string) =>
  `${normalizeIdentityText(artist)}\u0000${normalizeIdentityText(title)}`;

/** Returns the local song id: MusicBrainz ID first, then artist and title. */
export function createMatcher(library: readonly LibraryEntry[]) {
  const byMbid = new Map<string, string>();
  const byName = new Map<string, string>();
  for (const song of library) {
    if (song.recordingMbid) byMbid.set(song.recordingMbid, song.songId);
    for (const artist of [song.artists.join(', '), ...song.artists]) {
      if (normalizeIdentityText(artist)) {
        byName.set(key(artist, song.title), song.songId);
      }
    }
  }

  return (item: Matchable): string | null =>
    byMbid.get(item.recordingMbid) ??
    byName.get(key(item.artist, item.title)) ??
    (item.firstArtist
      ? byName.get(key(item.firstArtist, item.title))
      : undefined) ??
    null;
}

/** Library ids of recommendations, leaving out the ones marked not interested. */
export function recommendedSongIds(
  recommendations: readonly Matchable[],
  hidden: ReadonlySet<string>,
  find: (item: Matchable) => string | null,
): string[] {
  return recommendations.flatMap(item => {
    const songId = hidden.has(item.recordingMbid) ? null : find(item);
    return songId ? [songId] : [];
  });
}
