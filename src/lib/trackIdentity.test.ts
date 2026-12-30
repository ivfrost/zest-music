import {
  buildTrackIdentity,
  findUniqueArchiveMatch,
  normalizeIdentityText,
  trackBaseKey,
} from '@/lib/trackIdentity';
import { describe, expect, it } from 'vitest';

const base = {
  artists: ['Artist'],
  title: 'Song',
  album: 'Album',
  durationSeconds: 200,
  trackNumber: 3,
  discNumber: 1,
};

describe('track identity', () => {
  it('normalizes case, compatibility forms, diacritics and whitespace', () => {
    expect(normalizeIdentityText('  Café   ＲＯＣＫ ')).toBe('cafe rock');
  });

  it('treats missing disc as disc 1 and includes track/disc in the key', () => {
    const a = trackBaseKey({ ...base, discNumber: null });
    const b = trackBaseKey({ ...base, discNumber: 1 });
    const c = trackBaseKey({ ...base, discNumber: 2 });
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(trackBaseKey({ ...base, trackNumber: 4 })).not.toBe(a);
  });

  it('matches moved/renamed files by metadata within duration tolerance', () => {
    const archive = [
      buildTrackIdentity({ ...base, uri: 'content://old/one.mp3' }),
    ];
    const moved = buildTrackIdentity({
      ...base,
      uri: 'content://new/moved.mp3',
      durationSeconds: 202,
    });
    expect(findUniqueArchiveMatch(archive, moved, [moved])).toBe(archive[0]);

    const tooDifferent = buildTrackIdentity({
      ...base,
      uri: 'content://new/moved.mp3',
      durationSeconds: 205,
    });
    expect(findUniqueArchiveMatch(archive, tooDifferent, [tooDifferent])).toBe(
      null,
    );
  });

  it('prefers an exact URI match even when metadata differs', () => {
    const archive = [
      buildTrackIdentity({
        ...base,
        uri: 'content://same/file.mp3',
        title: 'Old title',
      }),
    ];
    const candidate = buildTrackIdentity({
      ...base,
      uri: 'content://same/file.mp3',
      title: 'Renamed tags',
    });
    expect(findUniqueArchiveMatch(archive, candidate, [candidate])).toBe(
      archive[0],
    );
  });

  it('does not restore when duplicate songs or archive rows match', () => {
    const archive = [
      buildTrackIdentity({ ...base, uri: 'content://old/a.mp3' }),
      buildTrackIdentity({ ...base, uri: 'content://old/b.mp3' }),
    ];
    const candidate = buildTrackIdentity({
      ...base,
      uri: 'content://new/a.mp3',
    });
    expect(findUniqueArchiveMatch(archive, candidate, [candidate])).toBe(null);

    const singleArchive = [
      buildTrackIdentity({ ...base, uri: 'content://old/a.mp3' }),
    ];
    const duplicateActive = [
      buildTrackIdentity({ ...base, uri: 'content://new/a.mp3' }),
      buildTrackIdentity({ ...base, uri: 'content://new/b.mp3' }),
    ];
    expect(
      findUniqueArchiveMatch(
        singleArchive,
        duplicateActive[0],
        duplicateActive,
      ),
    ).toBe(null);
  });

  it('handles missing tags without relinking a renamed file', () => {
    const untagged = {
      artists: ['Unknown Artist'],
      title: null,
      album: null,
      durationSeconds: 180,
      trackNumber: null,
      discNumber: null,
    };
    const archive = [
      buildTrackIdentity({
        ...untagged,
        title: 'Original file',
        uri: 'content://old/Original file.mp3',
      }),
    ];
    const renamed = buildTrackIdentity({
      ...untagged,
      title: 'Renamed file',
      uri: 'content://new/Renamed file.mp3',
    });
    expect(findUniqueArchiveMatch(archive, renamed, [renamed])).toBe(null);
  });
});
