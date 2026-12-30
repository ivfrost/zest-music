import {
  SIMILAR_OFFER_WINDOW_MS,
  getRecentPlayedSongs,
  getRecentSimilarOffers,
  recordSimilarOffers,
} from '@/db/privateDb';
import { useAudio, useAudioActions } from '@/hooks/useAudio';
import { useRecommendedSongIds } from '@/hooks/useDiscover';
import { useFavorites } from '@/hooks/useFavorites';
import useMusicLocations from '@/hooks/useMusicLocation';
import { parseStoredGenres } from '@/lib/genres';
import { SIMILAR_BATCH_SIZE, generateSimilarBatch } from '@/lib/similarQueue';
import { similarInputs } from '@/lib/similarRestore';
import type { SimilaritySong } from '@/lib/similarity';
import { useCallback, useMemo } from 'react';

export type PlaySimilarResult = { kind: 'started' } | { kind: 'none' };

type Catalog = {
  byId: Map<string, SimilaritySong>;
  idByUri: Map<string, string>;
};

/**
 * Builds and starts offline similar-song queues. All data comes from the local
 * library, Favorites, private listening stats and the local offer history.
 */
export function useSimilarQueue() {
  const { songs, releaseById } = useMusicLocations();
  const { songIds: favoriteSongIds } = useFavorites();
  const recommendedIds = useRecommendedSongIds();
  const { currentUri, queueUris, queueIndex, isSimilarQueue } = useAudio();
  const { playSimilarQueue, replaceUpcomingWithSimilar, appendSimilarUris } =
    useAudioActions();

  const catalog = useMemo<Catalog>(() => {
    const favorites = new Set(favoriteSongIds);
    const byId = new Map<string, SimilaritySong>();
    const idByUri = new Map<string, string>();
    for (const song of songs) {
      const release = releaseById.get(song.releaseId);
      byId.set(song.id, {
        id: song.id,
        title: song.title,
        uri: song.uri,
        identityKey: song.identityKey,
        artistIds: song.artistIds,
        releaseId: song.releaseId,
        recordingMbid: song.musicBrainzRecordingId,
        genres: parseStoredGenres(song.genres),
        releaseYear: release?.releaseYear ?? null,
        releaseType: release?.type ?? null,
        favorite: favorites.has(song.id),
        playCount: song.playCount,
        skipCount: song.skipCount,
        offeredCount: 0,
        recommended: recommendedIds.has(song.id),
      });
      idByUri.set(song.uri, song.id);
    }
    return { byId, idByUri };
  }, [songs, releaseById, favoriteSongIds, recommendedIds]);

  const buildUris = useCallback(
    (
      seedUri: string,
      options: {
        excludeUris: readonly string[];
        historyUris?: readonly string[];
        count?: number;
      },
    ): string[] => {
      const seedId = catalog.idByUri.get(seedUri);
      if (!seedId) return [];
      const seed = catalog.byId.get(seedId);
      if (!seed) return [];

      const lockedExcludeIds: string[] = [];
      for (const uri of options.excludeUris) {
        const id = catalog.idByUri.get(uri);
        if (id) lockedExcludeIds.push(id);
      }

      const recentIds: string[] = [];
      for (const played of getRecentPlayedSongs(25)) {
        const matchedId =
          (played.songId && catalog.byId.has(played.songId)
            ? played.songId
            : null) ??
          songs.find(song => song.identityKey === played.identityKey)?.id ??
          null;
        if (matchedId && !recentIds.includes(matchedId)) {
          recentIds.push(matchedId);
        }
      }

      const artistHistory = (options.historyUris ?? [])
        .slice(-9)
        .flatMap(uri => {
          const id = catalog.idByUri.get(uri);
          const song = id ? catalog.byId.get(id) : undefined;
          return song ? [{ artistIds: song.artistIds }] : [];
        });

      const offers = getRecentSimilarOffers(
        Date.now() - SIMILAR_OFFER_WINDOW_MS,
      );
      const songsWithOffers = [...catalog.byId.values()].map(song => ({
        ...song,
        offeredCount: offers.get(song.id)?.count ?? 0,
      }));

      const picks = generateSimilarBatch({
        seed,
        songs: songsWithOffers,
        recentIds,
        lockedExcludeIds,
        artistHistory,
        count: options.count ?? SIMILAR_BATCH_SIZE,
      });

      const uris: string[] = [];
      const offeredIds: string[] = [];
      for (const pick of picks) {
        const song = catalog.byId.get(pick.songId);
        if (!song) continue;
        uris.push(song.uri);
        offeredIds.push(song.id);
      }
      recordSimilarOffers(offeredIds, Date.now());
      return uris;
    },
    [catalog, songs],
  );

  const playSimilar = useCallback(
    async (seedUri: string): Promise<PlaySimilarResult> => {
      const seedId = catalog.idByUri.get(seedUri);
      if (!seedId) return { kind: 'none' };
      const seed = catalog.byId.get(seedId);
      const label = seed ? `Similar to ${seed.title}` : 'Similar songs';

      if (currentUri === seedUri) {
        const upcoming = buildUris(
          seedUri,
          similarInputs(
            {
              order: queueUris,
              currentIndex: queueIndex,
              isSimilar: isSimilarQueue,
            },
            seedUri,
          ),
        );
        if (upcoming.length === 0) return { kind: 'none' };
        replaceUpcomingWithSimilar(upcoming, label);
        return { kind: 'started' };
      }

      const upcoming = buildUris(seedUri, {
        excludeUris: [seedUri],
        historyUris: [seedUri],
      });
      if (upcoming.length === 0) return { kind: 'none' };
      await playSimilarQueue(seedUri, upcoming, label);
      return { kind: 'started' };
    },
    [
      buildUris,
      catalog.idByUri,
      currentUri,
      isSimilarQueue,
      playSimilarQueue,
      queueIndex,
      queueUris,
      replaceUpcomingWithSimilar,
    ],
  );

  /** Appends another batch when a similar queue is running low. */
  const extendSimilarQueue = useCallback(
    (seedUri: string, queuedUris: readonly string[]) => {
      const upcoming = buildUris(seedUri, {
        excludeUris: queuedUris,
        historyUris: queuedUris.slice(-9),
      });
      if (upcoming.length > 0) appendSimilarUris(upcoming);
    },
    [appendSimilarUris, buildUris],
  );

  return { playSimilar, extendSimilarQueue };
}
