import useMusicLocations from '@/hooks/useMusicLocation';
import { getLyricsDatabase } from '@/lib/lyrics/database';
import { foldLyric } from '@/lib/lyrics/match';
import { type LyricMatch, searchLyrics } from '@/lib/lyrics/store';
import type { Song } from '@/types/songs';
import { useEffect, useMemo, useState } from 'react';

export type LyricSongMatch = LyricMatch & { song: Song };

const MAX_MATCHES = 50;
/** Typing does not search until it pauses. */
const DEBOUNCE_MS = 200;

/** Lyric matches of library songs, without those already listed by title. */
export function useLyricSearch(
  query: string,
  excluded: readonly Song[],
): LyricSongMatch[] {
  const { songs } = useMusicLocations();
  const [found, setFound] = useState<LyricMatch[]>([]);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      void (async () => {
        const db = await getLyricsDatabase();
        const matches = db ? await searchLyrics(db, query) : [];
        if (!cancelled) setFound(matches);
      })().catch(error => console.warn('[Lyrics] Search failed:', error));
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  return useMemo(() => {
    // While typing, the last matches stay until the new ones arrive. A query
    // too short to search shows none.
    if (foldLyric(query).length < 3) return [];
    const songByUri = new Map(songs.map(song => [song.uri, song]));
    const skip = new Set(excluded.map(song => song.uri));
    return found
      .flatMap(match => {
        const song = songByUri.get(match.uri);
        return song && !skip.has(match.uri) ? [{ ...match, song }] : [];
      })
      .slice(0, MAX_MATCHES);
  }, [found, query, songs, excluded]);
}
