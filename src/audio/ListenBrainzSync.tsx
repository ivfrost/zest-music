import { getListenBrainz } from '@/lib/listenbrainz/service';
import { useEffect } from 'react';
import { AppState } from 'react-native';

/** Retries the queue at start and on return. Does nothing while off. */
export function ListenBrainzSync() {
  useEffect(() => {
    void getListenBrainz()?.flush();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void getListenBrainz()?.flush();
    });
    return () => subscription.remove();
  }, []);

  return null;
}
