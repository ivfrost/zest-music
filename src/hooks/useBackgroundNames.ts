import useMusicLocations from '@/hooks/useMusicLocation';
import { useLibraryDatabase } from '@/hooks/usePlaylists';
import { usePreferences } from '@/hooks/usePreferences';
import { lookUpNext } from '@/lib/names/background';
import { nextWait } from '@/lib/names/pace';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

/** Kept outside the hook: only starting the app again tries after giving up. */
let failures = 0;

/** Finds names little by little while the app is open, with lookups on. */
export function useBackgroundNames() {
  const db = useLibraryDatabase();
  const { reloadLibrary } = useMusicLocations();
  const { preferences } = usePreferences();
  const enabled = preferences.musicBrainzLookup;
  // Read through a ref so a new function does not restart the wait.
  const reload = useRef(reloadLibrary);
  reload.current = reloadLibrary;

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const step = async () => {
      let worked = true;
      if (AppState.currentState === 'active') {
        try {
          const result = await lookUpNext(db);
          worked = result.worked;
          failures = 0;
          if (result.changed) await reload.current();
        } catch (error) {
          console.warn('[Names] Background lookup failed:', String(error));
          failures += 1;
        }
      }
      const wait = nextWait(failures, worked);
      if (!cancelled && wait !== null) timer = setTimeout(step, wait);
    };
    // The first one waits too, so starting the app stays quiet.
    const first = nextWait(failures, true);
    if (first !== null) timer = setTimeout(step, first);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [db, enabled]);
}
