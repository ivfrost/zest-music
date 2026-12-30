import { updateRecommendations } from '@/lib/discover/service';
import { getListenBrainz } from '@/lib/listenbrainz/service';
import { useEffect } from 'react';
import { AppState } from 'react-native';

/**
 * At start and on return, retries the queue and renews stale recommendations,
 * which similar queues read from the cache. Does nothing while off.
 */
export function ListenBrainzSync() {
  useEffect(() => {
    const update = () => {
      void getListenBrainz()?.flush();
      void updateRecommendations(false);
    };
    update();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') update();
    });
    return () => subscription.remove();
  }, []);

  return null;
}
