import { generateSimilarBatch } from '@/lib/similarQueue';
import type { SimilaritySong } from '@/lib/similarity';
import { describe, expect, it } from 'vitest';

function song(
  id: string,
  overrides: Partial<SimilaritySong> = {},
): SimilaritySong {
  return {
    id,
    title: id,
    uri: `content://${id}`,
    identityKey: `key-${id}`,
    artistIds: [`artist-${id}`],
    releaseId: `release-${id}`,
    recordingMbid: null,
    genres: ['rock'],
    releaseYear: 2000,
    releaseType: 'album',
    favorite: false,
    playCount: 0,
    skipCount: 0,
    offeredCount: 0,
    ...overrides,
  };
}

const seed = song('seed', { artistIds: ['seed-artist'] });

describe('similar queue generation', () => {
  it('excludes seed, queued songs and recently played songs', () => {
    const songs = [
      seed,
      song('recent'),
      song('queued'),
      song('free-1'),
      song('free-2'),
      song('free-3'),
    ];
    const picks = generateSimilarBatch({
      seed,
      songs,
      recentIds: ['recent'],
      lockedExcludeIds: ['queued'],
      artistHistory: [],
      count: 3,
      rng: () => 0.5,
    });
    expect(picks.map(pick => pick.songId).sort()).toEqual([
      'free-1',
      'free-2',
      'free-3',
    ]);
  });

  it('relaxes the recent-play window before artist limits, then shortens the queue', () => {
    const songs = [
      seed,
      song('a1', { artistIds: ['artist-A'] }),
      song('a2', { artistIds: ['artist-A'] }),
      song('recent-b', { artistIds: ['artist-B'] }),
    ];
    const picks = generateSimilarBatch({
      seed,
      songs,
      recentIds: ['recent-b'],
      lockedExcludeIds: [],
      artistHistory: [],
      count: 3,
      rng: () => 0.1,
    });
    expect(picks).toHaveLength(3);
    expect(picks.map(pick => pick.songId)).toContain('recent-b');

    const allSameArtist = [
      seed,
      song('x1', { artistIds: ['artist-A'] }),
      song('x2', { artistIds: ['artist-A'] }),
      song('x3', { artistIds: ['artist-A'] }),
    ];
    const relaxedArtists = generateSimilarBatch({
      seed,
      songs: allSameArtist,
      recentIds: [],
      lockedExcludeIds: [],
      artistHistory: [],
      count: 3,
      rng: () => 0.1,
    });
    expect(relaxedArtists).toHaveLength(3);

    const country = Array.from({ length: 6 }, (_, i) =>
      song(`country${i}`, {
        genres: ['country'],
        favorite: true,
        playCount: 10_000,
        releaseYear: 2000,
        releaseType: 'album',
      }),
    );
    const shorter = generateSimilarBatch({
      seed,
      songs: [seed, song('only-rock'), ...country],
      recentIds: [],
      lockedExcludeIds: [],
      artistHistory: [],
      count: 10,
      rng: () => 0.1,
    });
    expect(shorter.map(pick => pick.songId)).toEqual(['only-rock']);
  });

  it('shrinks the 25-track recent exclusion in small libraries', () => {
    const songs = [seed, song('one'), song('two'), song('three')];
    const picks = generateSimilarBatch({
      seed,
      songs,
      recentIds: ['one', 'two', 'three'],
      lockedExcludeIds: [],
      artistHistory: [],
      count: 3,
      rng: () => 0.4,
    });
    expect(picks).toHaveLength(3);
    expect(new Set(picks.map(pick => pick.songId)).size).toBe(3);
  });

  it('never repeats songs within or across batches', () => {
    const songs = [
      seed,
      ...Array.from({ length: 11 }, (_, i) => song(`s${i}`)),
    ];
    const first = generateSimilarBatch({
      seed,
      songs,
      recentIds: [],
      lockedExcludeIds: [],
      artistHistory: [],
      count: 10,
      rng: () => 0.3,
    });
    expect(new Set(first.map(pick => pick.songId)).size).toBe(10);

    const second = generateSimilarBatch({
      seed,
      songs,
      recentIds: [],
      lockedExcludeIds: first.map(pick => pick.songId),
      artistHistory: [],
      count: 10,
      rng: () => 0.3,
    });
    expect(second).toHaveLength(1);
    expect(first.some(pick => pick.songId === second[0].songId)).toBe(false);
  });

  it('caps an artist at 2 per 10 and avoids back-to-back repeats', () => {
    const songs = [
      seed,
      ...Array.from({ length: 6 }, (_, i) =>
        song(`a${i}`, { artistIds: ['artist-A'] }),
      ),
      ...Array.from({ length: 10 }, (_, i) =>
        song(`b${i}`, { artistIds: [`artist-B${i}`] }),
      ),
    ];
    const picks = generateSimilarBatch({
      seed,
      songs,
      recentIds: [],
      lockedExcludeIds: [],
      artistHistory: [],
      count: 10,
      rng: () => 0.1,
    });
    const byId = new Map(songs.map(s => [s.id, s]));
    const artistIds = picks.map(pick => byId.get(pick.songId)?.artistIds[0]);
    for (let i = 1; i < artistIds.length; i += 1) {
      expect(artistIds[i]).not.toBe(artistIds[i - 1]);
    }
    for (let start = 0; start <= artistIds.length - 10; start += 1) {
      const window = artistIds.slice(start, start + 10);
      expect(window.filter(id => id === 'artist-A').length).toBeLessThanOrEqual(
        2,
      );
    }
  });

  it('uses the rare slot for zero-play candidates', () => {
    const zeroPlay = Array.from({ length: 6 }, (_, i) => song(`zero${i}`));
    const played = Array.from({ length: 6 }, (_, i) =>
      song(`played${i}`, { playCount: 20 }),
    );
    const picks = generateSimilarBatch({
      seed,
      songs: [seed, ...zeroPlay, ...played],
      recentIds: [],
      lockedExcludeIds: [],
      artistHistory: [],
      count: 5,
      rng: () => 0,
    });
    const rarePick = picks[4];
    expect(rarePick.rare).toBe(true);
    const rareSong = [...zeroPlay, ...played].find(
      candidate => candidate.id === rarePick.songId,
    );
    expect(rareSong?.playCount).toBe(0);
  });

  it('never queues country for a hip-hop or cloud-rap seed', () => {
    const hipHopSeed = song('seed', {
      genres: ['hip-hop'],
      artistIds: ['artist-seed'],
    });
    const country = Array.from({ length: 6 }, (_, i) =>
      song(`country${i}`, {
        genres: ['country'],
        artistIds: [`country-artist-${i}`],
        favorite: true,
        playCount: 1_000,
        releaseYear: 2000,
        releaseType: 'album',
      }),
    );
    const related = [
      song('rap', { genres: ['rap'] }),
      song('trap', { genres: ['trap'] }),
      song('cloud', { genres: ['cloud rap'] }),
    ];
    const picks = generateSimilarBatch({
      seed: hipHopSeed,
      songs: [hipHopSeed, ...country, ...related],
      recentIds: [],
      lockedExcludeIds: [],
      artistHistory: [],
      count: 10,
      rng: () => 0.2,
    });
    expect(picks.map(pick => pick.songId).sort()).toEqual([
      'cloud',
      'rap',
      'trap',
    ]);
    expect(
      generateSimilarBatch({
        seed: hipHopSeed,
        songs: [hipHopSeed, ...country],
        recentIds: [],
        lockedExcludeIds: [],
        artistHistory: [],
        count: 10,
        rng: () => 0.2,
      }),
    ).toEqual([]);
  });

  it('does not queue black metal for a metalcore seed', () => {
    const metalcoreSeed = song('seed', {
      genres: ['metalcore'],
      artistIds: ['artist-seed'],
    });
    const songs = [
      metalcoreSeed,
      song('black', { genres: ['black metal'] }),
      song('sympho-black', { genres: ['symphonic black metal'] }),
      song('post-hardcore', { genres: ['post-hardcore'] }),
      song('deathcore', { genres: ['deathcore'] }),
    ];
    const picks = generateSimilarBatch({
      seed: metalcoreSeed,
      songs,
      recentIds: [],
      lockedExcludeIds: [],
      artistHistory: [],
      count: 5,
      rng: () => 0.5,
    });
    expect(picks.map(pick => pick.songId).sort()).toEqual([
      'deathcore',
      'post-hardcore',
    ]);
  });

  it('uses same-artist genres when the seed has no genre tag', () => {
    const taglessSeed = song('seed', {
      genres: [],
      artistIds: ['artist-A'],
    });
    const sameArtist = song('same-artist', {
      genres: ['hip-hop'],
      artistIds: ['artist-A'],
    });
    const rap = song('rap', { genres: ['rap'], artistIds: ['artist-B'] });
    const country = song('country', {
      genres: ['country'],
      artistIds: ['artist-C'],
      favorite: true,
      playCount: 1000,
    });
    const picks = generateSimilarBatch({
      seed: taglessSeed,
      songs: [taglessSeed, sameArtist, rap, country],
      recentIds: [],
      lockedExcludeIds: [],
      artistHistory: [],
      count: 5,
      rng: () => 0.3,
    });
    expect(picks.map(pick => pick.songId).sort()).toEqual([
      'rap',
      'same-artist',
    ]);
  });

  it('lowers the chance of recently offered songs', () => {
    const bright = song('bright', { genres: ['rock'] });
    const dim = song('dim', { genres: ['rock'] });
    const plain = generateSimilarBatch({
      seed,
      songs: [seed, bright, dim],
      recentIds: [],
      lockedExcludeIds: [],
      artistHistory: [],
      count: 1,
      rng: () => 0.4,
    });
    const offered = generateSimilarBatch({
      seed,
      songs: [seed, { ...bright, offeredCount: 3 }, dim],
      recentIds: [],
      lockedExcludeIds: [],
      artistHistory: [],
      count: 1,
      rng: () => 0.4,
    });
    expect(plain[0].songId).toBe('bright');
    expect(offered[0].songId).toBe('dim');
  });
});
