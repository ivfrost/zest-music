import { lrcFromSync, pickLyrics } from '@/lib/lyrics/pick';
import { describe, expect, it } from 'vitest';

const synced = '[00:01.00]timed';
const plain = 'plain';

describe('pickLyrics', () => {
  it('prefers synced to plain', () => {
    expect(pickLyrics(plain, [synced])).toEqual({
      raw: synced,
      source: 'embedded',
    });
  });

  it('prefers the sidecar at equal kind', () => {
    expect(pickLyrics('side', [plain])).toEqual({
      raw: 'side',
      source: 'sidecar',
    });
    expect(pickLyrics(synced, ['[00:02.00]other'])?.source).toBe('sidecar');
  });

  it('ignores candidates without text', () => {
    expect(pickLyrics('[ar:X]', [plain])?.source).toBe('embedded');
    expect(pickLyrics(null, ['', '  '])).toBeNull();
  });
});

describe('lrcFromSync', () => {
  it('writes millisecond timestamps as LRC', () => {
    expect(
      lrcFromSync([
        { text: 'one', timestamp: 0 },
        { text: 'two', timestamp: 62500 },
      ]),
    ).toBe('[00:00.00]one\n[01:02.50]two');
  });
});
