import { getSongDisplayInfo } from '@/audio/trackHelpers';
import type { Song } from '@/types/songs';

export type NowPlayingMetadata = {
  title: string;
  artist: string;
  album?: string;
  artwork?: string;
  duration?: number;
  elapsedTime?: number;
  state: 'playing' | 'paused';
};

export type RemovedNowPlaying = {
  title: string;
  artist: string;
  album: string | null;
  artworkUri: string | null;
};

/** Builds the lock-screen / media-session metadata for the current track. */
export function buildPlaybackNotificationInfo(input: {
  currentSong: Pick<Song, 'title' | 'artistIds'> | null;
  artistNameById: ReadonlyMap<string, string>;
  release: { title: string; artworkUri: string | null } | null;
  removedNowPlaying: RemovedNowPlaying | null;
  durationSeconds: number;
  elapsedSeconds: number;
  isPlaying: boolean;
}): NowPlayingMetadata {
  const display = input.currentSong
    ? getSongDisplayInfo(input.currentSong, input.artistNameById)
    : null;
  const removed = input.removedNowPlaying;
  const album = removed?.album ?? input.release?.title ?? undefined;
  const artwork = removed?.artworkUri ?? input.release?.artworkUri ?? undefined;

  return {
    title: removed?.title ?? display?.title ?? 'Unknown track',
    artist: removed?.artist ?? display?.artist ?? 'Unknown Artist',
    ...(album ? { album } : {}),
    ...(artwork ? { artwork } : {}),
    duration: input.durationSeconds,
    elapsedTime: input.elapsedSeconds,
    state: input.isPlaying ? 'playing' : 'paused',
  };
}
