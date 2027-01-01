import { describe, expect, it } from 'vitest';
import { confirmNames } from './confirm';
import type { NameMatch } from './match';

const names = { artist: 'Mira', title: 'Boats' };
const match: NameMatch = {
  artist: 'The Mira',
  artistMbid: 'id-1',
  title: 'Boats',
  album: 'Tides',
  albumType: 'Album',
  releaseGroupMbid: 'group',
  firstReleased: null,
};
const confirm = (
  found: NameMatch | null,
  cover: string | null,
  edited = false,
) =>
  confirmNames(
    names,
    edited,
    async () => found,
    async () => cover,
  );

describe('confirmNames', () => {
  it('gives the published names with their album and cover', async () => {
    expect(await confirm(match, 'file:///cover')).toEqual({
      artist: 'The Mira',
      title: 'Boats',
      artistMusicBrainzId: 'id-1',
      album: 'Tides',
      albumType: 'Album',
      releaseGroupMusicBrainzId: 'group',
      artworkUri: 'file:///cover',
      found: true,
    });
  });

  it('keeps typed names and still takes the album', async () => {
    const result = await confirm(match, '', true);
    expect(result).toMatchObject({ artist: 'Mira', album: 'Tides' });
  });

  it('confirms there is nothing when MusicBrainz has no match', async () => {
    expect(await confirm(null, null)).toMatchObject({
      ...names,
      album: '',
      artworkUri: '',
      found: false,
    });
  });

  it('ignores a match for other names than the typed ones', async () => {
    const other = { ...match, title: 'Harbour' };
    expect(await confirm(other, 'x', true)).toMatchObject({ album: '' });
  });

  it('does not confirm while the cover or the lookup fails', async () => {
    await expect(confirm(match, null)).rejects.toThrow('Cover');
    await expect(
      confirmNames(
        names,
        false,
        async () => {
          throw new Error('MusicBrainz 503');
        },
        async () => '',
      ),
    ).rejects.toThrow('503');
  });
});
