import {
  startTransition,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';

/**
 * Whether the full player hides the screens behind it. Values read through
 * `useHeldWhileHidden` hold still meanwhile, so hidden screens do not redraw
 * on every skip and position tick.
 */
let covered = false;
const listeners = new Set<() => void>();

export function setPlayerCovering(next: boolean): void {
  if (covered === next) return;
  covered = next;
  for (const listener of listeners) listener();
}

const subscribeToCover = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function usePlayerCovering(): boolean {
  return useSyncExternalStore(subscribeToCover, () => covered);
}

/**
 * Reads a store, but holds the last value while the reader cannot be seen:
 * covered by the player, or `visible: false` (another tab). Updates run as
 * transitions, so catching up when the player closes can yield to the drag.
 */
export function useHeldWhileHidden<T>(
  subscribe: (listener: () => void) => () => void,
  read: () => T,
  visible = true,
): T {
  const [value, setValue] = useState(read);
  const readRef = useRef(read);
  readRef.current = read;

  const shown = useRef(value);

  useEffect(() => {
    if (!visible) return;
    const sync = () => {
      if (covered) return;
      // Compare here: React can still run a component for a same-value update.
      const next = readRef.current();
      if (Object.is(next, shown.current)) return;
      shown.current = next;
      startTransition(() => setValue(() => next));
    };
    listeners.add(sync);
    const unsubscribe = subscribe(sync);
    sync();
    return () => {
      listeners.delete(sync);
      unsubscribe();
    };
  }, [subscribe, visible]);

  return value;
}
