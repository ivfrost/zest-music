import { useEffect, useRef } from 'react';

export type TabName = '(artists)' | 'songs' | 'albums' | 'playlists';

const listeners = new Map<TabName, Set<() => void>>();

/** Call when the already-focused tab is pressed again. */
export function reselectTab(tab: TabName): void {
  for (const listener of listeners.get(tab) ?? []) listener();
}

/** Runs `onReselect` when the screen's own tab is pressed while focused. */
export function useTabReselect(tab: TabName, onReselect: () => void): void {
  const callback = useRef(onReselect);
  callback.current = onReselect;

  useEffect(() => {
    const listener = () => callback.current();
    const set = listeners.get(tab) ?? new Set();
    listeners.set(tab, set.add(listener));
    return () => {
      set.delete(listener);
    };
  }, [tab]);
}
