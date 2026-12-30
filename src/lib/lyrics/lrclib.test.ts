import { USER_AGENT } from '@/lib/http';
import {
  type TrackQuery,
  isSendable,
  queryKey,
  requestLyrics,
} from '@/lib/lyrics/lrclib';
import { describe, expect, it, vi } from 'vitest';

const track: TrackQuery = {
  uri: 'a',
  title: 'Café del Mar',
  artist: 'Energy 52',
  album: 'Trance',
  durationSeconds: 200,
};

const record = {
  trackName: 'Cafe Del Mar',
  artistName: 'energy 52',
  duration: 201.5,
  instrumental: false,
  syncedLyrics: '[00:01.00]line',
  plainLyrics: 'line',
};

function reply(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
) {
  const fetcher = vi.fn(
    async (_url: string | URL | Request, _init?: RequestInit) =>
      new Response(typeof body === 'string' ? body : JSON.stringify(body), {
        status,
        headers,
      }),
  );
  return { fetcher, ask: (q = track) => requestLyrics(q, fetcher, signal()) };
}

const signal = () => new AbortController().signal;
const missing = { type: 'result', kind: 'missing', raw: null };

describe('requestLyrics', () => {
  it('asks only the get endpoint, with four fields and the app name', async () => {
    const { fetcher, ask } = reply(record);
    await ask();
    const [url, init] = fetcher.mock.calls[0];
    const parsed = new URL(String(url));
    expect(parsed.origin + parsed.pathname).toBe('https://lrclib.net/api/get');
    expect(Object.fromEntries(parsed.searchParams)).toEqual({
      track_name: 'Café del Mar',
      artist_name: 'Energy 52',
      album_name: 'Trance',
      duration: '200',
    });
    expect(init?.headers).toEqual({ 'User-Agent': USER_AGENT });
    expect(init?.method ?? 'GET').toBe('GET');
  });

  it('takes a match within two seconds, synced first', async () => {
    expect(await reply(record).ask()).toEqual({
      type: 'result',
      kind: 'synced',
      raw: '[00:01.00]line',
    });
    expect(await reply({ ...record, syncedLyrics: null }).ask()).toEqual({
      type: 'result',
      kind: 'plain',
      raw: 'line',
    });
  });

  it('rejects another title, artist or length', async () => {
    for (const wrong of [
      { trackName: 'Cafe Del Mar (Remix)' },
      { artistName: 'Someone' },
      { duration: 203 },
      { duration: null },
    ]) {
      expect(await reply({ ...record, ...wrong }).ask()).toEqual(missing);
    }
  });

  it('keeps instrumental apart from not found', async () => {
    expect(
      await reply({ ...record, instrumental: true, syncedLyrics: null }).ask(),
    ).toEqual({ type: 'result', kind: 'instrumental', raw: null });
    expect(await reply({ name: 'TrackNotFound' }, 404).ask()).toEqual(missing);
    expect(await reply({ name: 'ValidationError' }, 400).ask()).toEqual(
      missing,
    );
  });

  it('reports how long to wait', async () => {
    expect(await reply({}, 429, { 'Retry-After': '7' }).ask()).toEqual({
      type: 'limited',
      retryAfterMs: 7000,
    });
    expect(await reply('busy', 429).ask()).toEqual({
      type: 'limited',
      retryAfterMs: 60_000,
    });
    expect(await reply('x', 503, { 'Retry-After': '1' }).ask()).toEqual({
      type: 'limited',
      retryAfterMs: 1000,
    });
    expect(await reply('x', 500).ask()).toEqual({
      type: 'server',
      retryAfterMs: null,
    });
  });

  it('never reads a failure as not found', async () => {
    expect(await reply('<html>', 200).ask()).toEqual({
      type: 'server',
      retryAfterMs: null,
    });
    const offline = async () => {
      throw new TypeError('Network request failed');
    };
    expect(await requestLyrics(track, offline, signal())).toEqual({
      type: 'network',
    });
  });
});

describe('isSendable', () => {
  it('needs a title, a known artist and a usable length', () => {
    expect(isSendable(track)).toBe(true);
    for (const wrong of [
      { title: ' ' },
      { artist: 'Unknown Artist' },
      { artist: '' },
      { durationSeconds: 0 },
      { durationSeconds: 4000 },
    ]) {
      expect(isSendable({ ...track, ...wrong })).toBe(false);
    }
  });

  it('changes its key with the tags', () => {
    expect(queryKey(track)).toBe(queryKey({ ...track, uri: 'b' }));
    expect(queryKey(track)).not.toBe(queryKey({ ...track, title: 'x' }));
  });
});
