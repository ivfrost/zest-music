import { getLyricsDatabase } from '@/lib/lyrics/database';
import type { ParsedLyrics } from '@/lib/lyrics/parse';
import { getLyrics, subscribeLyrics } from '@/lib/lyrics/store';
import { useEffect, useState } from 'react';

/**
 * Stored lyrics of a song, or null. Updates when indexing reaches the song.
 * `undefined` while the next song loads after one that had lyrics, so the panel
 * can stay up instead of showing the cover for a moment.
 */
export function useTrackLyrics(
  uri: string | null,
): ParsedLyrics | null | undefined {
  const [loaded, setLoaded] = useState<{
    uri: string;
    lyrics: ParsedLyrics | null;
  } | null>(null);

  useEffect(() => {
    if (!uri) return;
    let request = 0;
    let cancelled = false;
    const load = async () => {
      const current = ++request;
      const db = await getLyricsDatabase();
      const lyrics = db ? await getLyrics(db, uri) : null;
      // A newer read, or a newer song, wins.
      if (!cancelled && current === request) setLoaded({ uri, lyrics });
    };
    const read = () => {
      load().catch(error =>
        console.warn('[Lyrics] Could not read lyrics:', error),
      );
    };
    read();
    const unsubscribe = subscribeLyrics(uris => {
      if (uris.includes(uri)) read();
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [uri]);

  // Never show the previous song's lyrics while this one loads.
  if (loaded?.uri === uri) return loaded.lyrics;
  return uri && loaded?.lyrics ? undefined : null;
}
