import { useListenBrainzStatus } from '@/hooks/useListenBrainz';
import useMusicLocations from '@/hooks/useMusicLocation';
import { createMatcher, recommendedSongIds } from '@/lib/discover/matching';
import {
  getCachedRecommendations,
  getDiscoverStore,
  getDiscoverVersion,
  subscribeDiscover,
} from '@/lib/discover/service';
import { useMemo, useSyncExternalStore } from 'react';

/** Changes whenever the wishlist, hidden items or matches change. */
export function useDiscoverVersion() {
  return useSyncExternalStore(subscribeDiscover, getDiscoverVersion);
}

export function useLibraryMatcher() {
  const { songs, artistNameById } = useMusicLocations();
  return useMemo(
    () =>
      createMatcher(
        songs.map(song => ({
          songId: song.id,
          title: song.title,
          artists: song.artistIds.flatMap(id => artistNameById.get(id) ?? []),
          recordingMbid: song.musicBrainzRecordingId ?? null,
        })),
      ),
    [songs, artistNameById],
  );
}

/**
 * Owned songs ListenBrainz recommends, from the cache only. Empty when not
 * connected. The set changes only when its contents do.
 */
export function useRecommendedSongIds(): ReadonlySet<string> {
  const status = useListenBrainzStatus();
  const version = useDiscoverVersion();
  const find = useLibraryMatcher();
  const key = useMemo(() => {
    void version;
    if (!status?.connected) return '';
    const hidden = new Set(
      getDiscoverStore()
        ?.list('hidden')
        .map(item => item.recordingMbid),
    );
    return recommendedSongIds(getCachedRecommendations(), hidden, find)
      .sort()
      .join('\n');
  }, [status, version, find]);
  return useMemo(() => new Set(key ? key.split('\n') : []), [key]);
}
