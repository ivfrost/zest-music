import { parseLyrics } from '@/lib/lyrics/parse';
import { describe, expect, it } from 'vitest';

describe('parseLyrics', () => {
  it('reads timed lines, repeats and empty lines', () => {
    expect(
      parseLyrics(
        '[ar:X]\r\n[00:12.50][01:02.00] Hello\r\n[00:20.00]\r\n[00:30] Bye\r\n',
      ),
    ).toEqual({
      synced: true,
      lines: [
        { timeSeconds: 12.5, text: 'Hello' },
        { timeSeconds: 30, text: 'Bye' },
        { timeSeconds: 62, text: 'Hello' },
      ],
    });
  });

  it('applies the offset and drops word timestamps', () => {
    expect(
      parseLyrics('[offset:+500]\n[00:10.00]<00:10.00>Hi <00:10.40>there')
        ?.lines,
    ).toEqual([{ timeSeconds: 9.5, text: 'Hi there' }]);
  });

  it('keeps untimed text in order, without section-only tags', () => {
    expect(parseLyrics('\uFEFF[ti:Song]\none\n\ntwo\n[Chorus]')).toEqual({
      synced: false,
      lines: [
        { timeSeconds: null, text: 'one' },
        { timeSeconds: null, text: 'two' },
        { timeSeconds: null, text: '[Chorus]' },
      ],
    });
  });

  it('returns null when no text remains', () => {
    expect(parseLyrics('[ar:X]\n\n')).toBeNull();
    expect(parseLyrics('[00:01.00]\n')).toBeNull();
  });
});
