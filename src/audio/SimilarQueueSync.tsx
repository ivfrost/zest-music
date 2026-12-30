import { useAudio } from '@/hooks/useAudio';
import { useSimilarQueue } from '@/hooks/useSimilarQueue';
import { SIMILAR_LOW_WATER } from '@/lib/similarQueue';
import { useEffect, useRef } from 'react';

/**
 * Extends a running similar-song queue in batches as it runs low, without
 * repeating any song already queued.
 */
export function SimilarQueueSync() {
  const { isSimilarQueue, similarSeedUri, queueUris, queueIndex } = useAudio();
  const { extendSimilarQueue } = useSimilarQueue();
  const lastAttempt = useRef<string | null>(null);

  const remainingAhead =
    queueIndex >= 0 ? queueUris.length - 1 - queueIndex : 0;

  useEffect(() => {
    if (!isSimilarQueue || !similarSeedUri) return;
    if (remainingAhead > SIMILAR_LOW_WATER) return;

    const key = `${similarSeedUri}|${queueUris.length}|${queueIndex}|${queueUris[queueUris.length - 1] ?? ''}`;
    if (lastAttempt.current === key) return;
    lastAttempt.current = key;
    extendSimilarQueue(similarSeedUri, queueUris);
  }, [
    isSimilarQueue,
    similarSeedUri,
    queueUris,
    queueIndex,
    remainingAhead,
    extendSimilarQueue,
  ]);

  return null;
}
