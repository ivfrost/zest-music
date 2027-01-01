import * as schema from '@/db/schema';
import useMusicLocations from '@/hooks/useMusicLocation';
import { useLibraryDatabase } from '@/hooks/usePlaylists';
import { eq } from 'drizzle-orm';
import { useEffect, useState } from 'react';

type Origin = typeof schema.songOrigin.$inferSelect;

/** A song with what was recorded about its file. All local. */
export function useSongDetails(uri: string | null) {
  const db = useLibraryDatabase();
  const { songs } = useMusicLocations();
  const song = songs.find(candidate => candidate.uri === uri) ?? null;
  const [found, setFound] = useState<{
    uri: string;
    origin: Origin | null;
    fromTitle: boolean;
  } | null>(null);

  useEffect(() => {
    if (!uri || !song) return;
    let cancelled = false;
    void Promise.all([
      db
        .select()
        .from(schema.songOrigin)
        .where(eq(schema.songOrigin.uri, uri))
        .limit(1),
      db
        .select()
        .from(schema.songNames)
        .where(eq(schema.songNames.uri, uri))
        .limit(1),
    ])
      .then(([[origin], [decision]]) => {
        if (cancelled) return;
        setFound({
          uri,
          origin: origin ?? null,
          fromTitle:
            decision?.status === 'accepted' &&
            !decision.edited &&
            song.artistSource !== 'tag',
        });
      })
      .catch(() => console.warn('[SongInfo] Could not read song details'));
    return () => {
      cancelled = true;
    };
  }, [db, uri, song]);

  // The previous song's answer must not show under this one.
  const current = found?.uri === uri ? found : null;
  return {
    song,
    origin: current?.origin ?? null,
    fromTitle: current?.fromTitle ?? false,
  };
}
