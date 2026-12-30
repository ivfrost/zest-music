import { useCallback } from 'react';
import { useHeldWhileHidden } from './playerCover';

export type PlayStats = {
  /** Last actual start this session, keyed by song URI. */
  lastPlayedAt: Record<string, number>;
  /** Completed plays this session, added to the persisted `playCount`. */
  increments: Record<string, number>;
  /** Explicit user-change skips this session, added to `skipCount`. */
  skips: Record<string, number>;
};

const emptyStats = (): PlayStats => ({
  lastPlayedAt: {},
  increments: {},
  skips: {},
});

let snapshot: PlayStats = emptyStats();
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function noteSessionPlayStarted(uri: string, at: number): void {
  snapshot = {
    ...snapshot,
    lastPlayedAt: { ...snapshot.lastPlayedAt, [uri]: at },
  };
  emit();
}

export function noteSessionPlayCompleted(uri: string): void {
  snapshot = {
    ...snapshot,
    increments: {
      ...snapshot.increments,
      [uri]: (snapshot.increments[uri] ?? 0) + 1,
    },
  };
  emit();
}

export function noteSessionSkip(uri: string): void {
  snapshot = {
    ...snapshot,
    skips: {
      ...snapshot.skips,
      [uri]: (snapshot.skips[uri] ?? 0) + 1,
    },
  };
  emit();
}

export function resetSessionPlayStats(): void {
  snapshot = emptyStats();
  emit();
}

function getPlayStats(): PlayStats {
  return snapshot;
}

function subscribeToPlayStats(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Pass `enabled: false` while playback updates cannot change what is on screen
 * (for example an A–Z list that does not show play counts). The component then
 * skips re-rendering on every track start and reads the latest snapshot when it
 * renders for another reason.
 */
export function usePlayStats(enabled = true): PlayStats {
  const subscribe = useCallback(
    (listener: () => void) =>
      enabled ? subscribeToPlayStats(listener) : () => {},
    [enabled],
  );
  return useHeldWhileHidden(subscribe, getPlayStats);
}
