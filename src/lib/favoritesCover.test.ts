import {
  artworkModeCover,
  chosenFavoritesCover,
  favoritesArtworkSongId,
} from '@/lib/favoritesCover';
import { getPlaylistCoverPreset } from '@/lib/playlistCovers';
import { describe, expect, it } from 'vitest';

describe('Favorites cover', () => {
  it('defaults to a star on ochre', () => {
    expect(chosenFavoritesCover(null, null)).toEqual({
      icon: 'star',
      color: 'ochre',
    });
  });

  it('remembers the chosen icon while song artwork is on', () => {
    const stored = artworkModeCover({ icon: 'moon', color: 'teal' });
    expect(getPlaylistCoverPreset(stored.icon, stored.color)).toBeNull();
    expect(chosenFavoritesCover(stored.icon, stored.color)).toEqual({
      icon: 'moon',
      color: 'teal',
    });
  });

  it('uses the first song only when none was chosen', () => {
    const members = new Set(['a', 'b']);
    const has = (id: string) => members.has(id);
    expect(favoritesArtworkSongId(null, 'a', has)).toBe('a');
    expect(favoritesArtworkSongId('b', 'a', has)).toBe('b');
    expect(favoritesArtworkSongId('gone', 'a', has)).toBeNull();
  });
});
