import { useCallback, useSyncExternalStore } from 'react';
import { audioEngine } from '@/audio/audioEngine';

export type PlayStats = {
  /** Last play this session, keyed by song URI. */
  lastPlayedAt: Record<string, number>;
  /** Plays this session, added to the persisted `playCount`. */
  increments: Record<string, number>;
};

let snapshot: PlayStats = { lastPlayedAt: {}, increments: {} };
const listeners = new Set<() => void>();

// Fast Refresh re-runs this module, so drop the previous listener first.
const engine = globalThis as { __playStatsDispose?: () => void };
engine.__playStatsDispose?.();
engine.__playStatsDispose = audioEngine.onTrackPlayed(uri => {
  snapshot = {
    lastPlayedAt: { ...snapshot.lastPlayedAt, [uri]: Date.now() },
    increments: {
      ...snapshot.increments,
      [uri]: (snapshot.increments[uri] ?? 0) + 1,
    },
  };
  for (const listener of listeners) listener();
});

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
  return useSyncExternalStore(subscribe, getPlayStats);
}
