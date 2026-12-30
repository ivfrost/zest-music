import type { QueueSnapshot, RepeatMode } from '@/types/playback';

type SimilarQueue = {
  order: readonly string[];
  currentIndex: number;
  repeatMode: RepeatMode;
};

function insertAfter(list: readonly string[], anchor: string, uri: string) {
  const index = list.indexOf(anchor) + 1;
  return [...list.slice(0, index), uri, ...list.slice(index)];
}

/** The songs of `queue` that are in `order`, as many times as they are there. */
function sameSongs(queue: readonly string[], order: readonly string[]) {
  const left = new Map<string, number>();
  for (const uri of order) left.set(uri, (left.get(uri) ?? 0) + 1);
  return queue.filter(uri => {
    const count = left.get(uri) ?? 0;
    left.set(uri, count - 1);
    return count > 0;
  });
}

/**
 * The queue to return to when similar songs are turned off. The playing song
 * stays current, so playback never restarts. What was still to come follows
 * it, without the songs already played in similar mode.
 */
export function buildRestoredQueue(
  previous: QueueSnapshot | null,
  active: SimilarQueue,
): QueueSnapshot {
  const currentUri = active.order[active.currentIndex];
  const anchor = previous?.order[previous.currentIndex];
  const played = active.order.slice(0, active.currentIndex + 1);

  if (!previous || !currentUri || !anchor) {
    return {
      currentRoute: '',
      label: '',
      queue: played,
      order: [...played],
      currentIndex: active.currentIndex,
      isShuffling: false,
      repeatMode: active.repeatMode,
    };
  }

  const heard = new Set(played);
  const before = previous.order
    .slice(0, previous.currentIndex + 1)
    .filter(uri => uri !== currentUri);
  const after = previous.order
    .slice(previous.currentIndex + 1)
    .filter(uri => !heard.has(uri));
  const order = [...before, currentUri, ...after];

  let queue = [...order];
  if (previous.isShuffling) {
    queue = sameSongs(previous.queue, order);
    if (!queue.includes(currentUri)) {
      queue = insertAfter(queue, anchor, currentUri);
    }
  }

  return { ...previous, queue, order, currentIndex: before.length };
}

/**
 * What a similar queue keeps ahead of the upcoming picks. Nothing from a normal
 * queue: that one is saved whole, and must not limit what can be picked.
 */
export function similarHistory(
  order: readonly string[],
  currentIndex: number,
  isSimilar: boolean,
): string[] {
  return order.slice(isSimilar ? 0 : currentIndex, currentIndex + 1);
}

/** What a batch seeded from the playing song leaves out and remembers. */
export function similarInputs(
  queue: {
    order: readonly string[];
    currentIndex: number;
    isSimilar: boolean;
  },
  seedUri: string,
): { excludeUris: readonly string[]; historyUris: readonly string[] } {
  if (!queue.isSimilar) {
    return { excludeUris: [seedUri], historyUris: [seedUri] };
  }
  return {
    excludeUris: queue.order,
    historyUris: queue.order.slice(0, queue.currentIndex + 1),
  };
}
