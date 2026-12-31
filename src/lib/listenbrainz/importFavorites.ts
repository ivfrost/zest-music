import type { Matchable } from '@/lib/discover/matching';

/** A track favorited on ListenBrainz. */
export type RemoteFavorite = {
  recordingMbid: string | null;
  recordingMsid: string | null;
  artist: string | null;
  title: string | null;
  /** When it was favorited there, in milliseconds. */
  createdAt: number | null;
};

export type ImportPlan = {
  /** Songs not yet in Favorites, oldest first. */
  add: { songId: string; favorite: RemoteFavorite }[];
  /** How many of `total` are in the library. */
  found: number;
  total: number;
  /** "Artist – Title" of the rest, where ListenBrainz knows the names. */
  unmatched: string[];
};

/** Plans an import. It only ever adds. */
export function planFavoritesImport(
  remote: readonly RemoteFavorite[],
  find: (item: Matchable) => string | null,
  favorited: ReadonlySet<string>,
  /** Songs unfavorited here that ListenBrainz has not heard about yet. */
  removing: ReadonlySet<string>,
): ImportPlan {
  const add: ImportPlan['add'] = [];
  const unmatched: string[] = [];
  const seen = new Set<string>();
  let found = 0;

  const oldestFirst = [...remote].sort(
    (a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0),
  );
  for (const favorite of oldestFirst) {
    const songId = find({
      recordingMbid: favorite.recordingMbid ?? '',
      artist: favorite.artist ?? '',
      title: favorite.title ?? '',
      firstArtist: null,
    });
    if (!songId) {
      if (favorite.artist && favorite.title) {
        unmatched.push(`${favorite.artist} – ${favorite.title}`);
      }
      continue;
    }
    found += 1;
    if (seen.has(songId) || favorited.has(songId) || removing.has(songId)) {
      continue;
    }
    seen.add(songId);
    add.push({ songId, favorite });
  }

  return { add, found, total: remote.length, unmatched };
}

/** What to say when there is nothing to add. */
export function describeNothingToImport(plan: ImportPlan): string {
  const { found, total } = plan;
  if (total === 0) return 'You have no favorites on ListenBrainz.';
  if (found === total) {
    return total === 1
      ? 'Your favorite on ListenBrainz is already in Favorites here.'
      : `All ${total} of your ListenBrainz favorites are already in Favorites here.`;
  }
  const missing = total - found;
  const rest = `${missing} ${missing === 1 ? 'is' : 'are'} not in your library.`;
  return found === 0
    ? `None of your ${total} ListenBrainz favorites are in your library.`
    : `${found} of your ${total} ListenBrainz favorites are already in Favorites here. ${rest}`;
}
