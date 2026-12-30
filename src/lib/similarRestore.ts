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

/**
 * The queue to return to when similar songs are turned off. The playing song
 * stays current, so playback never restarts.
 */
export function buildRestoredQueue(
  previous: QueueSnapshot | null,
  active: SimilarQueue,
): QueueSnapshot {
  const currentUri = active.order[active.currentIndex];
  const anchor = previous?.order[previous.currentIndex];

  if (!previous || !currentUri || !anchor) {
    const played = active.order.slice(0, active.currentIndex + 1);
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

  const found = previous.order.indexOf(currentUri);
  if (found >= 0) return { ...previous, currentIndex: found };

  return {
    ...previous,
    queue: insertAfter(previous.queue, anchor, currentUri),
    order: insertAfter(previous.order, anchor, currentUri),
    currentIndex: previous.currentIndex + 1,
  };
}
