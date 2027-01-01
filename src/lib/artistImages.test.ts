import { fetchArtistImage } from '@/lib/artistImages';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const preferences = {
  artistImages: 'off' as 'off' | 'wikimedia',
  artistImageDeezerFallback: false,
};

vi.mock('@/lib/preferences', () => ({
  getPreferences: () => preferences,
  subscribeToPreferences: () => () => {},
}));

vi.mock('@/lib/storage', () => ({
  STORAGE_KEYS: { artistImages: '@test/artistImages' },
  storage: {
    getItem: async () => null,
    setItem: async () => {},
  },
}));

vi.mock('react-native', () => ({ PixelRatio: { get: () => 2 } }));

vi.mock('expo-file-system', () => ({
  Directory: class {
    exists = true;
    create() {}
  },
  File: class {
    exists = false;
    delete() {}
    move() {}
  },
  Paths: { document: 'file:///document' },
}));

describe('artist image network gate', () => {
  beforeEach(() => {
    preferences.artistImages = 'off';
    preferences.artistImageDeezerFallback = false;
  });

  it('makes no request before artist images are opted in', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      fetchArtistImage(
        { id: 'artist-1', name: 'Artist', musicBrainzId: null },
        'wikimedia',
      ),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchMock).not.toHaveBeenCalled();

    vi.unstubAllGlobals();
  });

  it('attempts a request only after artist images are enabled', async () => {
    preferences.artistImages = 'wikimedia';
    const fetchMock = vi.fn().mockRejectedValue(new Error('Network down'));
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      fetchArtistImage(
        { id: 'artist-2', name: 'Artist', musicBrainzId: null },
        'wikimedia',
      ),
    ).rejects.toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.unstubAllGlobals();
  });

  // Last: the fake clock leaves the shared request queue ahead of time.
  it('retries a busy MusicBrainz three times', async () => {
    preferences.artistImages = 'wikimedia';
    vi.useFakeTimers();
    const fetchMock = vi.fn(async () => new Response('', { status: 503 }));
    vi.stubGlobal('fetch', fetchMock);

    const failed = expect(
      fetchArtistImage(
        { id: 'artist-3', name: 'Artist', musicBrainzId: null },
        'wikimedia',
      ),
    ).rejects.toThrow('503');
    await vi.advanceTimersByTimeAsync(60_000);
    await failed;
    expect(fetchMock).toHaveBeenCalledTimes(4);

    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
});
