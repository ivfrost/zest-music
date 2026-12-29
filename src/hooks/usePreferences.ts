import {
  getPreferences,
  loadPreferences,
  subscribeToPreferences,
  updatePreferences,
} from '@/lib/preferences';
import { useEffect, useSyncExternalStore } from 'react';

export function usePreferences() {
  const preferences = useSyncExternalStore(
    subscribeToPreferences,
    getPreferences,
  );

  useEffect(() => {
    void loadPreferences();
  }, []);

  return { preferences, updatePreferences };
}
