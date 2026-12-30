import {
  artistImageSource,
  heroImageWidths,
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

describe('heroImageWidths', () => {
  it.each([
    [1.5, 250],
    [2, 330],
    [2.625, 500],
    [3, 500],
    [3.5, 960],
    [4, 960],
  ])('covers a %sx screen with a %ipx Commons image', (ratio, commons) => {
    expect(heroImageWidths(ratio).commons).toBe(commons);
  });

  it('asks Deezer for a size that covers the screen', () => {
    expect(heroImageWidths(2).deezer).toBe(500);
    expect(heroImageWidths(3.5).deezer).toBe(1000);
  });
});
