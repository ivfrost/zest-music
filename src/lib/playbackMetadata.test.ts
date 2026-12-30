import { buildPlaybackNotificationInfo } from '@/lib/playbackMetadata';
import { describe, expect, it } from 'vitest';

const artists = new Map([
  ['a1', 'Artist One'],
  ['a2', 'Artist Two'],
]);

describe('buildPlaybackNotificationInfo', () => {
  it('builds metadata from the current song and release', () => {
    expect(
      buildPlaybackNotificationInfo({
        currentSong: { title: 'Track', artistIds: ['a1', 'a2'] },
        artistNameById: artists,
        release: { title: 'Album', artworkUri: 'file:///cover.jpg' },
        removedNowPlaying: null,
        durationSeconds: 200,
        elapsedSeconds: 42,
        isPlaying: true,
      }),
    ).toEqual({
      title: 'Track',
      artist: 'Artist One, Artist Two',
      album: 'Album',
      artwork: 'file:///cover.jpg',
      duration: 200,
      elapsedTime: 42,
      state: 'playing',
    });
  });

  it('prefers the removed-folder snapshot over library data', () => {
    expect(
      buildPlaybackNotificationInfo({
        currentSong: { title: 'Track', artistIds: ['a1'] },
        artistNameById: artists,
        release: { title: 'Album', artworkUri: 'file:///cover.jpg' },
        removedNowPlaying: {
          title: 'Removed',
          artist: 'Gone Artist',
          album: 'Removed Album',
          artworkUri: 'file:///removed.jpg',
        },
        durationSeconds: 90,
        elapsedSeconds: 0,
        isPlaying: false,
      }),
    ).toMatchObject({
      title: 'Removed',
      artist: 'Gone Artist',
      album: 'Removed Album',
      artwork: 'file:///removed.jpg',
      state: 'paused',
    });
  });

  it('falls back when nothing is known', () => {
    const info = buildPlaybackNotificationInfo({
      currentSong: null,
      artistNameById: artists,
      release: null,
      removedNowPlaying: null,
      durationSeconds: 0,
      elapsedSeconds: 0,
      isPlaying: false,
    });
    expect(info.title).toBe('Unknown track');
    expect(info.artist).toBe('Unknown Artist');
    expect(info.album).toBeUndefined();
    expect(info.artwork).toBeUndefined();
  });
});
