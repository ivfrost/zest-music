import { getSongDisplayInfo } from '@/audio/trackHelpers';
import useMusicLocations from '@/hooks/useMusicLocation';
import { usePreferences } from '@/hooks/usePreferences';
import { lyricsDownloader, setDownloadLibrary } from '@/lib/lyrics/download';
import { subscribeLyrics } from '@/lib/lyrics/store';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/** Indexing saves song by song; wait for a pause before looking again. */
const SETTLE_MS = 2000;

/** Runs the lyrics download while it is switched on and the app is open. */
export function LyricsDownloadSync() {
  const { preferences } = usePreferences();
  const { songs, artistNameById, releaseById } = useMusicLocations();
  const [active, setActive] = useState(AppState.currentState === 'active');
  const enabled = preferences.downloadLyrics;

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      setActive(state === 'active');
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    setDownloadLibrary(
      songs.map(song => {
        const { title, artist } = getSongDisplayInfo(song, artistNameById);
        const album = releaseById.get(song.releaseId)?.title;
        return {
          uri: song.uri,
          title,
          artist,
          album: album && album !== 'Unknown Album' ? album : null,
          durationSeconds: song.duration ?? 0,
        };
      }),
    );
    if (enabled && active) void lyricsDownloader.start();
  }, [songs, artistNameById, releaseById, enabled, active]);

  useEffect(() => {
    if (!enabled || !active) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Songs indexed after a pass ended are picked up by another one.
    const unsubscribe = subscribeLyrics(() => {
      clearTimeout(timer);
      timer = setTimeout(() => void lyricsDownloader.start(), SETTLE_MS);
    });
    return () => {
      unsubscribe();
      clearTimeout(timer);
      void lyricsDownloader.stop();
    };
  }, [enabled, active]);

  return null;
}
