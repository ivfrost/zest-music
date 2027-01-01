import {
  type ArtistImage,
  fetchArtistImage,
  isArtistImageCancellation,
  isFetchingPaused,
  noteFetchFailure,
  readCachedArtistImages,
  readOfflineCachedArtistImages,
} from '@/lib/artistImages';
import type { Artist } from '@/types/artists';
import type { ArtistImageSource } from '@/types/preferences';
import { useEffect, useMemo, useState } from 'react';

/** MusicBrainz allows one request per second. */
const REQUEST_INTERVAL_MS = 1_200;

/** Failures are not cached on disk, so retry each artist once per launch. */
const failed = new Set<string>();

export function useArtistImages(
  artists: readonly Artist[],
  source: ArtistImageSource,
  visible?: ReadonlySet<string>,
): ReadonlyMap<string, ArtistImage | null> {
  const [images, setImages] = useState<ReadonlyMap<string, ArtistImage | null>>(
    new Map(),
  );

  useEffect(() => {
    let cancelled = false;

    if (source === 'off') {
      void (async () => {
        const cached = await readOfflineCachedArtistImages(artists);
        if (!cancelled) setImages(new Map(cached));
      })();
      return () => {
        cancelled = true;
      };
    }

    if (artists.length === 0) {
      setImages(new Map());
      return;
    }

    void (async () => {
      const cached = await readCachedArtistImages(artists);
      if (cancelled) return;
      setImages(new Map(cached));

      for (const artist of artists) {
        if (cancelled) return;
        // Only rows on screen ask the network and decode artwork.
        if (visible && !visible.has(artist.id)) continue;
        if (
          isFetchingPaused() ||
          cached.has(artist.id) ||
          failed.has(artist.id)
        ) {
          if (isFetchingPaused()) break;
          continue;
        }

        try {
          const url = await fetchArtistImage(artist);
          if (cancelled) return;
          setImages(previous => new Map(previous).set(artist.id, url));
        } catch (error) {
          if (cancelled || isArtistImageCancellation(error)) return;
          if (noteFetchFailure(error)) break;
          if (failed.has(artist.id)) continue;
          failed.add(artist.id);
          console.warn('[ArtistImages] Lookup failed', { error });
          setImages(previous => new Map(previous).set(artist.id, null));
        }

        await new Promise(resolve => setTimeout(resolve, REQUEST_INTERVAL_MS));
        if (cancelled) return;
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [artists, source, visible]);

  return useMemo(() => {
    if (source === 'off') {
      return new Map(
        [...images].filter(([, image]) => image?.kind === 'local'),
      );
    }
    return images;
  }, [images, source]);
}
