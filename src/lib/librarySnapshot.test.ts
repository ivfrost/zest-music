import {
  loadLibrarySnapshot,
  saveLibrarySnapshot,
} from '@/lib/librarySnapshot';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const stored = new Map<string, string>();

vi.mock('@/lib/storage', () => ({
  STORAGE_KEYS: { librarySnapshot: '@test/librarySnapshot' },
  storage: {
    getItem: async (key: string) => stored.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      stored.set(key, value);
    },
  },
}));

const song = {
  id: '00000000-0000-4000-8000-000000000001',
  title: 'Song',
  uri: 'content://song.mp3',
  size: 1,
  lastModified: null,
  duration: 200,
  playCount: 7,
  skipCount: 3,
  lastPlayedAt: 123456,
  trackNumber: 1,
  discNumber: null,
  identityKey: 'artist\u0000song\u0000album\u00001',
  genres: '["rock"]',
  metadataRevision: 2,
  releaseId: '00000000-0000-4000-8000-000000000002',
  musicBrainzRecordingId: null,
  musicBrainzTrackId: null,
  artistIds: [],
  fileName: null,
  tagTitle: null,
  artistSource: null,
  codec: null,
  bitrate: null,
  sampleRate: null,
  bitDepth: null,
};

describe('library snapshot privacy', () => {
  beforeEach(() => stored.clear());

  it('never writes listening history into the backed-up snapshot', async () => {
    await saveLibrarySnapshot({ songs: [song], artists: [], releases: [] });
    const raw = JSON.parse(stored.get('@test/librarySnapshot') ?? '{}');
    expect(raw.songs[0].playCount).toBe(0);
    expect(raw.songs[0].skipCount).toBe(0);
    expect(raw.songs[0].lastPlayedAt).toBeNull();

    const loaded = await loadLibrarySnapshot();
    expect(loaded?.songs[0].playCount).toBe(0);
    expect(loaded?.songs[0].lastPlayedAt).toBeNull();
  });

  it('strips legacy stats already present in a saved snapshot', async () => {
    stored.set(
      '@test/librarySnapshot',
      JSON.stringify({ songs: [song], artists: [], releases: [] }),
    );
    const loaded = await loadLibrarySnapshot();
    expect(loaded?.songs[0].playCount).toBe(0);
    expect(loaded?.songs[0].skipCount).toBe(0);
    expect(loaded?.songs[0].lastPlayedAt).toBeNull();
  });
});
