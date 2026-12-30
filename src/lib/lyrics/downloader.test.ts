import { type DownloaderDeps, createDownloader } from '@/lib/lyrics/downloader';
import type { Answer, TrackQuery } from '@/lib/lyrics/lrclib';
import { describe, expect, it, vi } from 'vitest';

const track = (uri: string): TrackQuery => ({
  uri,
  title: uri,
  artist: 'Artist',
  album: null,
  durationSeconds: 100,
});
const found: Answer = { type: 'result', kind: 'synced', raw: 'x' };
const server: Answer = { type: 'server', retryAfterMs: null };

/** A clock that only moves when the runner sleeps. */
function setup(
  uris: string[],
  answers: Answer[] = [],
  overrides: Partial<DownloaderDeps> = {},
) {
  let now = 0;
  const sleeps: number[] = [];
  const requests: { uri: string; at: number }[] = [];
  const saved: string[] = [];
  const stored = new Set<string>();
  const downloader = createDownloader({
    enabled: () => true,
    pending: async () => uris.filter(uri => !stored.has(uri)).map(track),
    request: async query => {
      requests.push({ uri: query.uri, at: now });
      return answers.shift() ?? found;
    },
    save: async query => {
      stored.add(query.uri);
      saved.push(query.uri);
    },
    online: async () => true,
    waitForOnline: async () => {},
    sleep: async ms => {
      sleeps.push(ms);
      now += ms;
    },
    now: () => now,
    random: () => 0.5,
    ...overrides,
  });
  return { downloader, requests, saved, sleeps };
}

describe('lyrics downloader', () => {
  it('asks nothing before consent', async () => {
    const { downloader, requests } = setup(['a'], [], {
      enabled: () => false,
      pending: async () => {
        throw new Error('not even the list');
      },
    });
    await downloader.start();
    expect(requests).toEqual([]);
  });

  it('asks one song at a time, at least a second apart', async () => {
    const { downloader, requests, saved } = setup(['a', 'b', 'c']);
    await downloader.start();
    expect(saved).toEqual(['a', 'b', 'c']);
    expect(requests.map(r => r.at)).toEqual([0, 1100, 2200]);
    expect(downloader.state()).toEqual({ status: 'idle', done: 3, total: 3 });
  });

  it('waits what a 429 or 503 asks, plus jitter', async () => {
    for (const answer of [
      { type: 'limited', retryAfterMs: 10_000 },
      { type: 'server', retryAfterMs: 10_000 },
    ] satisfies Answer[]) {
      const { downloader, requests, saved } = setup(['a'], [answer]);
      await downloader.start();
      expect(requests[1].at).toBe(11_500);
      expect(saved).toEqual(['a']);
    }
  });

  it('pauses offline without counting, and goes on after', async () => {
    let online = false;
    let resumed = 0;
    const answers: Answer[] = Array(8).fill({ type: 'network' });
    const { downloader, saved } = setup(['a'], [], {
      online: async () => online,
      waitForOnline: async () => {
        resumed += 1;
        online = true;
      },
      request: async () => {
        // Every failure finds the phone offline again.
        const answer = answers.shift() ?? found;
        if (answer.type === 'network') online = false;
        return answer;
      },
    });
    await downloader.start();
    expect(resumed).toBe(9);
    expect(saved).toEqual(['a']);
  });

  it('counts a server error only while online', async () => {
    let online = true;
    const answers: Answer[] = Array(7).fill(server);
    const { downloader, saved } = setup(['a'], [], {
      online: async () => online,
      waitForOnline: async () => {
        online = true;
      },
      request: async () => {
        online = answers.length === 0;
        return answers.shift() ?? found;
      },
    });
    await downloader.start();
    expect(saved).toEqual(['a']);
  });

  it('stops after five server errors in a row, until reset', async () => {
    const { downloader, requests, sleeps } = setup(
      ['a', 'b'],
      Array(5).fill(server),
    );
    await downloader.start();
    expect(requests.map(r => r.uri)).toEqual(['a', 'b', 'a', 'b', 'a']);
    expect(sleeps.filter(ms => ms > 1100)).toEqual([
      5750, 11_500, 23_000, 46_000,
    ]);
    expect(downloader.state().status).toBe('failed');
    await downloader.start();
    expect(requests).toHaveLength(5);
    downloader.reset();
    await downloader.start();
    expect(requests).toHaveLength(7);
  });

  it('does not count failures of a network that says it is up', async () => {
    const { downloader, saved } = setup(
      ['a'],
      Array(7).fill({ type: 'network' }),
    );
    await downloader.start();
    expect(saved).toEqual(['a']);
  });

  it('saves nothing when switched off during a request', async () => {
    let signal: AbortSignal | undefined;
    const { downloader, saved } = setup(['a', 'b'], [], {
      request: async (_query, given) => {
        signal = given;
        downloader.stop();
        return found;
      },
    });
    await downloader.start();
    expect(signal?.aborted).toBe(true);
    expect(saved).toEqual([]);
  });

  it('never has two requests at once after off and on', async () => {
    let inFlight = 0;
    let most = 0;
    const release: (() => void)[] = [];
    const { downloader } = setup(['a'], [], {
      request: async () => {
        most = Math.max(most, ++inFlight);
        await new Promise<void>(resolve => release.push(resolve));
        inFlight -= 1;
        return found;
      },
    });
    const first = downloader.start();
    await vi.waitFor(() => expect(release).toHaveLength(1));
    downloader.stop();
    const second = downloader.start();
    release[0]();
    await vi.waitFor(() => expect(release).toHaveLength(2));
    release[1]();
    await Promise.all([first, second]);
    expect(most).toBe(1);
  });

  it('still honours the wait after a stop and a new start', async () => {
    let now = 0;
    const waits: number[] = [];
    const again = setup(['a'], [{ type: 'limited', retryAfterMs: 600_000 }], {
      now: () => now,
      sleep: async ms => {
        waits.push(ms);
        // The app is left during the first wait.
        if (waits.length === 1) void again.downloader.stop();
        else now += ms;
      },
    });
    await again.downloader.start();
    await again.downloader.start();
    expect(waits).toEqual([690_000, 690_000]);
    expect(again.requests).toHaveLength(2);
  });

  it('waits longer each time the server keeps refusing', async () => {
    const busy: Answer = { type: 'limited', retryAfterMs: 1000 };
    const { downloader, sleeps } = setup(['a'], Array(4).fill(busy));
    await downloader.start();
    expect(sleeps).toEqual([1150, 5750, 11_500, 23_000]);
  });

  it('moves on from a song whose request keeps failing', async () => {
    const { downloader, saved } = setup(['a', 'b'], [{ type: 'network' }]);
    await downloader.start();
    expect(saved).toEqual(['b', 'a']);
  });
});
