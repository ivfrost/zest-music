import { isPrivateStorageAvailable } from '@/db/privateDb';
import useMusicLocations from '@/hooks/useMusicLocation';
import { useRestoreFavorites } from '@/hooks/useRestoreFavorites';
import { useEffect, useRef } from 'react';

/** Adds waiting favorites once a scan has finished. */
export function WaitingFavoritesSync() {
  const { isScanning } = useMusicLocations();
  const { library, playlistId, restore } = useRestoreFavorites();
  const restoreRef = useRef(restore);
  restoreRef.current = restore;

  useEffect(() => {
    if (isScanning || !playlistId || library.length === 0) return;
    if (!isPrivateStorageAvailable()) return;
    restoreRef.current([]).catch(error => {
      console.warn('[Favorites] Could not add waiting favorites', error);
    });
  }, [isScanning, library, playlistId]);

  return null;
}
