import type { AppPreferences, ArtistImageSource } from '@/types/preferences';

/** Collapses the two image switches into one lookup strategy. */
export function artistImageSource(
  preferences: Pick<
    AppPreferences,
    'artistImages' | 'artistImageDeezerFallback'
  >,
): ArtistImageSource {
  if (preferences.artistImages === 'off') return 'off';
  return preferences.artistImageDeezerFallback
    ? 'wikimedia-deezer'
    : 'wikimedia';
}

/**
 * Resets the legacy default-on artist image lookup once. A user who already
 * made a choice on the consent screen has the migration flag set and is left
 * untouched.
 */
export function migrateArtistImagesPrivacy(preferences: AppPreferences): {
  preferences: AppPreferences;
  changed: boolean;
} {
  if (preferences.artistImagesPrivacyMigrated) {
    return { preferences, changed: false };
  }

  return {
    preferences: {
      ...preferences,
      artistImages: 'off',
      artistImageDeezerFallback: false,
      artistImagesPrivacyMigrated: true,
    },
    changed: true,
  };
}
