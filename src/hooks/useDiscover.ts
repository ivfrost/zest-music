import useMusicLocations from '@/hooks/useMusicLocation';
import { createMatcher } from '@/lib/discover/matching';
import { getDiscoverVersion, subscribeDiscover } from '@/lib/discover/service';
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
