import { getLyricsDatabase } from '@/lib/lyrics/database';
import { countDownloads, subscribeLyrics } from '@/lib/lyrics/store';
import { useEffect, useState } from 'react';

/** How many songs have downloaded lyrics, kept current. */
export function useDownloadedLyricsCount(): number {
  const [count, setCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      void (async () => {
        const db = await getLyricsDatabase();
        const next = db ? await countDownloads(db) : 0;
        if (!cancelled) setCount(next);
      })().catch(error => console.warn('[Lyrics] Could not count:', error));
    load();
    const unsubscribe = subscribeLyrics(load);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  return count;
}
