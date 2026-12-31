import { useFavorites } from '@/hooks/useFavorites';
import useMusicLocations from '@/hooks/useMusicLocation';
import { showConnectOffer } from '@/lib/listenbrainz/offer';
import type { TrackInfo } from '@/lib/listenbrainz/payload';
import { getListenBrainz } from '@/lib/listenbrainz/service';
import { useCallback, useSyncExternalStore } from 'react';

const noSubscribe = () => () => {};

export function useListenBrainzStatus() {
  const engine = getListenBrainz();
  return useSyncExternalStore(
    engine?.subscribe ?? noSubscribe,
    () => engine?.getStatus() ?? null,
  );
}

/** Favorites as ListenBrainz needs them, and the hook for explicit toggles. */
export function useFavoriteSync() {
  const { songs, artistNameById, releaseById } = useMusicLocations();
  const { songIds: favoriteIds } = useFavorites();

  const tracksFor = useCallback(
    (songIds: ReadonlySet<string>): TrackInfo[] =>
      songs
        .filter(song => songIds.has(song.id))
        .map(song => ({
          artist: song.artistIds
            .map(id => artistNameById.get(id))
            .filter(Boolean)
            .join(', '),
          title: song.title,
          release: releaseById.get(song.releaseId)?.title ?? null,
          recordingMbid: song.musicBrainzRecordingId ?? null,
        })),
    [songs, artistNameById, releaseById],
  );

  /** Only for user actions; removals of folders or files never come here. */
  const noteFavoriteChange = useCallback(
    (songIds: readonly string[], favorited: boolean) => {
      const engine = getListenBrainz();
      if (!engine) return;
      engine.onFavoriteChange(tracksFor(new Set(songIds)), favorited ? 1 : 0);
      if (
        favorited &&
        engine.takeConnectOffer(new Set([...favoriteIds, ...songIds]).size)
      ) {
        showConnectOffer();
      }
    },
    [favoriteIds, tracksFor],
  );

  const favoritesToUpload = useCallback(
    () => getListenBrainz()?.favoritesToUpload(tracksFor(favoriteIds)) ?? [],
    [favoriteIds, tracksFor],
  );

  return { noteFavoriteChange, favoritesToUpload, tracksFor };
}
