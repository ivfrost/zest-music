import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPlaySession, userTrackChangeOutcome } from '../lib/playSession';

const openDescriptor = vi.hoisted(() =>
  vi.fn(async (uri: string) => ({ path: `/fd/${uri}`, handle: 1, size: 1 })),
);

vi.mock('expo-crypto', () => ({}));
vi.mock('expo-file-system', () => ({ File: class {} }));
vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));
vi.mock('react-native-audio-api', () => ({
  AudioContext: class {
    destination = {};
    createBiquadFilter() {
      const param = { value: 0 };
      return {
        type: '',
        frequency: param,
        Q: param,
        gain: param,
        connect() {},
      };
    }
    createMediaElementSource() {
      return { connect() {}, disconnect() {} };
    }
  },
  AudioManager: {
    addSystemEventListener() {},
    observeAudioInterruptions() {},
    getDevicesInfo: async () => ({ availableOutputs: [] }),
  },
  getAudioDuration: async () => 180,
}));
vi.mock('../../modules/saf-file-descriptor', () => ({
  openSafFileDescriptor: openDescriptor,
  closeSafFileDescriptor: async () => {},
}));
vi.mock('./audioCache', () => ({
  PARTIAL_SUFFIX: '.partial',
  getCacheDirectory: () => ({}),
  maintainAudioCache() {},
  touchCacheEntry() {},
}));

const SKIP_GAP_MS = 100;
const track = (name: string) => `content://${name}`;

async function setup() {
  vi.resetModules();
  const { audioEngine } = await import('./audioEngine');
  const started: string[] = [];
  const skipped: string[] = [];
  let session: { uri: string } | null = null;
  audioEngine.onTrackPlayed(uri => {
    started.push(uri);
    session = { uri };
  });

  // Stands in for the native <Audio> element, which loads once it has a source.
  let attached: string | null = null;
  audioEngine.subscribe(() => {
    const { sourceUri } = audioEngine.getSnapshot();
    if (sourceUri === attached) return;
    attached = sourceUri;
    if (!sourceUri) return;
    queueMicrotask(() =>
      audioEngine.handleLoaded({
        play: () => audioEngine.handlePlayState(true),
        pause() {},
        seekToTime() {},
      } as never),
    );
  });

  /** A next/previous press, as AudioProvider.playQueueTrackAt issues it. */
  const skipTo = (name: string) => {
    if (session) {
      const state = createPlaySession(0, 180);
      if (userTrackChangeOutcome(state) === 'skipped') {
        skipped.push(session.uri);
      }
      session = null;
    }
    void audioEngine.load(track(name), { skip: true });
  };
  const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  const opened = () => openDescriptor.mock.calls.map(([uri]) => uri);

  await audioEngine.load(track('a'));
  await wait(1000);
  return { audioEngine, skipTo, wait, opened, started, skipped };
}

beforeEach(() => {
  vi.useFakeTimers();
  openDescriptor.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('rapid skips', () => {
  it('loads a single skip without waiting', async () => {
    const { audioEngine, skipTo, wait } = await setup();
    skipTo('b');
    await wait(0);
    expect(audioEngine.getSnapshot()).toMatchObject({
      currentUri: track('b'),
      isPlaying: true,
    });
  });

  it('shows each track at once but only loads where the burst ends', async () => {
    const { audioEngine, skipTo, wait, opened } = await setup();
    for (const name of ['b', 'c', 'd', 'e']) {
      skipTo(name);
      expect(audioEngine.getSnapshot().currentUri).toBe(track(name));
      await wait(SKIP_GAP_MS);
    }
    await wait(1000);
    expect(opened()).toEqual(['a', 'b', 'e'].map(track));
    expect(audioEngine.getSnapshot()).toMatchObject({
      currentUri: track('e'),
      isPlaying: true,
    });
  });

  it('counts no play or skip for tracks passed over in a burst', async () => {
    const { skipTo, wait, started, skipped } = await setup();
    for (const name of ['b', 'c', 'd', 'e']) {
      skipTo(name);
      await wait(SKIP_GAP_MS);
    }
    await wait(1000);
    // b was loaded and heard briefly; c and d never were.
    expect(started).toEqual(['a', 'b', 'e'].map(track));
    expect(skipped).toEqual(['a', 'b'].map(track));
  });

  it('counts every track when skips are not rapid', async () => {
    const { skipTo, wait, started, skipped } = await setup();
    for (const name of ['b', 'c']) {
      skipTo(name);
      await wait(1000);
    }
    expect(started).toEqual(['a', 'b', 'c'].map(track));
    expect(skipped).toEqual(['a', 'b'].map(track));
  });

  it('never delays a track change that is not a skip', async () => {
    const { audioEngine, skipTo, wait } = await setup();
    skipTo('b');
    await wait(SKIP_GAP_MS);
    void audioEngine.load(track('c'));
    await wait(0);
    expect(audioEngine.getSnapshot()).toMatchObject({
      currentUri: track('c'),
      isPlaying: true,
    });
  });

  it('stays paused when paused while a burst settles', async () => {
    const { audioEngine, skipTo, wait } = await setup();
    skipTo('b');
    await wait(SKIP_GAP_MS);
    skipTo('c');
    audioEngine.pause();
    await wait(1000);
    expect(audioEngine.getSnapshot()).toMatchObject({
      currentUri: track('c'),
      isPlaying: false,
    });
  });

  it('does not prefetch while a burst settles', async () => {
    const { audioEngine, skipTo, wait, opened } = await setup();
    skipTo('b');
    await wait(SKIP_GAP_MS);
    skipTo('c');
    await audioEngine.prefetch(track('d'));
    expect(opened()).not.toContain(track('d'));
    await wait(1000);
    await audioEngine.prefetch(track('d'));
    expect(opened()).toContain(track('d'));
  });
});

describe('seek bar across a track change', () => {
  it('ignores position events from the previous source', async () => {
    const { audioEngine } = await setup();
    await audioEngine.load(track('a'));
    const old = audioEngine.getSnapshot();
    audioEngine.handlePositionChange(old.sourceUri, old.sourceGeneration, 42);
    expect(audioEngine.getSnapshot().currentTime).toBe(42);

    const loading = audioEngine.load(track('b'));
    audioEngine.handlePositionChange(old.sourceUri, old.sourceGeneration, 43);
    expect(audioEngine.getSnapshot().currentTime).toBe(0);
    await loading;
    audioEngine.handlePositionChange(old.sourceUri, old.sourceGeneration, 44);
    expect(audioEngine.getSnapshot().currentTime).toBe(0);
  });

  it('allows seeking only once the shown track is ready', async () => {
    const { audioEngine } = await setup();
    await audioEngine.load(track('a'));
    await vi.advanceTimersByTimeAsync(0);
    expect(audioEngine.canSeek(track('a'))).toBe(true);

    const loading = audioEngine.load(track('b'));
    expect(audioEngine.canSeek(track('a'))).toBe(false);
    expect(audioEngine.canSeek(track('b'))).toBe(false);
    await loading;
    await vi.advanceTimersByTimeAsync(0);
    expect(audioEngine.canSeek(track('b'))).toBe(true);
  });
});
