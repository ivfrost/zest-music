import { readArtworkColor, writeArtworkColor } from '@/db/artworkColor';
import type { LibraryDatabase } from '@/db/library';
import { useLibraryDatabase } from '@/hooks/usePlaylists';
import { usePreferences } from '@/hooks/usePreferences';
import { createArtworkColorCache, readableGlow } from '@/lib/artworkColor';
import { getPreferences, loadPreferences } from '@/lib/preferences';
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { dominantArtworkColor } from '../../modules/artwork-color';

let cache: ReturnType<typeof createArtworkColorCache> | null = null;

function artworkColorCache(db: LibraryDatabase) {
  cache ??= createArtworkColorCache({
    read: uri => readArtworkColor(db, uri),
    write: (uri, color) => writeArtworkColor(db, uri, color),
    extract: dominantArtworkColor,
  });
  return cache;
}

type GlowTheme = Parameters<typeof readableGlow>[1];

/** The color of the glow behind the large artwork, or null for none. */
export function useArtworkGlow(
  artworkUri: string | null,
  isShown: boolean,
  theme: GlowTheme,
): string | null {
  const colors = artworkColorCache(useLibraryDatabase());
  const { preferences } = usePreferences();
  const uri =
    Platform.OS === 'android' && preferences.artworkGlow ? artworkUri : null;
  const [, setResolved] = useState(0);
  /** The cover color on screen; null is the theme color. */
  const showing = useRef<string | null>(null);

  useEffect(() => {
    if (!uri || !isShown || colors.peek(uri) !== undefined) return;
    let isCurrent = true;
    void (async () => {
      // The setting reads as on until the saved value arrives.
      await loadPreferences();
      if (!isCurrent || !getPreferences().artworkGlow) return;
      await colors.resolve(uri);
      // A result for an earlier cover is cached but never drawn.
      if (isCurrent) setResolved(count => count + 1);
    })();
    return () => {
      isCurrent = false;
    };
  }, [colors, uri, isShown]);

  if (!uri) {
    showing.current = null;
    return null;
  }
  const known = colors.peek(uri);
  // Until this cover's color is ready, the one already showing stays.
  if (known !== undefined) showing.current = known;

  return readableGlow(showing.current ?? theme.primary, theme);
}
