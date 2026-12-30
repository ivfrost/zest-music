import {
  artistImageSource,
  migrateArtistImagesPrivacy,
} from '@/lib/artistImagePolicy';
import { AppPreferencesSchema } from '@/types/preferences';
import { describe, expect, it } from 'vitest';

describe('artist image privacy defaults', () => {
  it('defaults new preferences to off with Deezer off', () => {
    const preferences = AppPreferencesSchema.parse({});
    expect(preferences.artistImages).toBe('off');
    expect(preferences.artistImageDeezerFallback).toBe(false);
    expect(preferences.artistImagesPrivacyMigrated).toBe(false);
  });

  it('resets legacy default-on lookups once on upgrade', () => {
    const legacy = AppPreferencesSchema.parse({
      artistImages: 'wikimedia',
      artistImageDeezerFallback: true,
    });
    const migrated = migrateArtistImagesPrivacy(legacy);
    expect(migrated.changed).toBe(true);
    expect(migrated.preferences.artistImages).toBe('off');
    expect(migrated.preferences.artistImageDeezerFallback).toBe(false);
    expect(migrated.preferences.artistImagesPrivacyMigrated).toBe(true);
  });

  it('does not override a choice made on the new consent screen', () => {
    const chosen = AppPreferencesSchema.parse({
      artistImages: 'wikimedia',
      artistImagesPrivacyMigrated: true,
      artistImageDeezerFallback: true,
    });
    const migrated = migrateArtistImagesPrivacy(chosen);
    expect(migrated.changed).toBe(false);
    expect(migrated.preferences.artistImages).toBe('wikimedia');
    expect(migrated.preferences.artistImageDeezerFallback).toBe(true);
  });

  it('keeps Deezer as a separate opt-in', () => {
    expect(
      artistImageSource({
        artistImages: 'wikimedia',
        artistImageDeezerFallback: false,
      }),
    ).toBe('wikimedia');
    expect(
      artistImageSource({
        artistImages: 'wikimedia',
        artistImageDeezerFallback: true,
      }),
    ).toBe('wikimedia-deezer');
    expect(
      artistImageSource({
        artistImages: 'off',
        artistImageDeezerFallback: true,
      }),
    ).toBe('off');
  });
});
