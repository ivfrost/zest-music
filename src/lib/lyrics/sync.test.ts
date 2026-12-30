import type { FoundLyrics } from '@/lib/lyrics/pick';
import type { LyricsFile } from '@/lib/lyrics/read';
import { createLyricsQueue, lyricsSignature } from '@/lib/lyrics/sync';
import { describe, expect, it } from 'vitest';

const file = (uri: string, lastModified = 1): LyricsFile => ({
  uri,
  name: `${uri}.mp3`,
  size: 10,
  lastModified,
});

function setup(read: (file: LyricsFile) => Promise<FoundLyrics | null>) {
  const rows = new Map<string, string>();
  const reads: string[] = [];
  const queue = createLyricsQueue({
    signatures: async () => new Map(rows),
    save: async (uri, signature) => {
      rows.set(uri, signature);
    },
    remove: async uri => {
      rows.delete(uri);
    },
    read: async item => {
      reads.push(item.uri);
      return read(item);
    },
    pause: async () => {},
  });
  return { queue, rows, reads };
}

describe('lyricsSignature', () => {
  it('changes with the audio file and with the sidecar', () => {
    const sidecar = { uri: 'a.lrc', size: 2, lastModified: 1 };
    const base = lyricsSignature(file('a'));
    expect(lyricsSignature(file('a', 2))).not.toBe(base);
    const withSidecar = lyricsSignature({ ...file('a'), sidecar });
    expect(withSidecar).not.toBe(base);
    expect(
      lyricsSignature({
        ...file('a'),
        sidecar: { ...sidecar, lastModified: 2 },
      }),
    ).not.toBe(withSidecar);
  });
});

describe('lyrics queue', () => {
  it('reads each file once until it changes', async () => {
    const { queue, reads } = setup(async () => null);
    await queue.add([file('a'), file('b')]);
    await queue.add([file('a'), file('b', 2)]);
    expect(reads).toEqual(['a', 'b', 'b']);
  });

  it('keeps no row after a failed read, and tries again', async () => {
    let fail = false;
    const { queue, rows, reads } = setup(async item => {
      if (fail && item.uri === 'a') throw new Error('unreadable');
      return null;
    });
    await queue.add([file('a')]);
    fail = true;
    await queue.add([file('a', 2), file('b')]);
    expect([...rows.keys()]).toEqual(['b']);
    fail = false;
    await queue.add([file('a', 2)]);
    expect(reads).toEqual(['a', 'a', 'b', 'a']);
    expect(rows.has('a')).toBe(true);
  });

  it('saves nothing for a song removed while it was being read', async () => {
    const { queue, rows, reads } = setup(async item => {
      if (item.uri === 'a') queue.retain(new Set(['c']));
      return null;
    });
    await queue.add([file('a'), file('b'), file('c')]);
    expect(reads).toEqual(['a', 'c']);
    expect([...rows.keys()]).toEqual(['c']);
  });

  it('still reads the songs that stay after a removal', async () => {
    let removed = false;
    const { queue, rows } = setup(async () => {
      if (!removed) queue.retain(new Set(['a', 'b']));
      removed = true;
      return null;
    });
    await queue.add([file('a'), file('b')]);
    expect([...rows.keys()].sort()).toEqual(['a', 'b']);
  });
});
