import { audioEngine } from '@/audio/audioEngine';
import { useHeldWhileHidden } from '@/lib/playerCover';
import { useSyncExternalStore } from 'react';

const readUri = () => audioEngine.getSnapshot().currentUri;
/** Half seconds are enough for a progress bar; native ticks come faster. */
const readPosition = () => Math.round(audioEngine.getCurrentTime() * 2) / 2;

/**
 * The playing track, for screens that the full player can cover. Pass whether
 * the screen is the visible one.
 */
export function useCurrentSongUri(visible = true): string | null {
  return useHeldWhileHidden(audioEngine.subscribe, readUri, visible);
}

/** Position for the mini player, which the full player hides. */
export function useCoverablePosition(): number {
  return useHeldWhileHidden(audioEngine.subscribe, readPosition);
}

const ignore = () => () => {};

/** Position for the full player's seek bar. It holds while collapsed. */
export function usePlaybackPosition(isShown: boolean): number {
  return useSyncExternalStore(
    isShown ? audioEngine.subscribe : ignore,
    readPosition,
  );
}
