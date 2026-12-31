import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const system = vi.hoisted(() => ({
  outputs: [] as { id: string; category: string }[],
  routeChanged: null as ((event: { reason: string }) => void) | null,
}));

vi.mock('expo-crypto', () => ({}));
vi.mock('expo-file-system', () => ({ File: class {} }));
vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));
vi.mock('react-native-audio-api', () => ({
  AudioContext: class {
    destination = {};
    async resume() {}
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
    addSystemEventListener(
      _name: string,
      listener: (event: { reason: string }) => void,
    ) {
      system.routeChanged = listener;
    },
    observeAudioInterruptions() {},
    getDevicesInfo: async () => ({ availableOutputs: system.outputs }),
  },
  getAudioDuration: async () => 180,
}));
vi.mock('../../modules/saf-file-descriptor', () => ({
  openSafFileDescriptor: async (uri: string) => ({
    path: `/fd/${uri}`,
    handle: 1,
    size: 1,
  }),
  closeSafFileDescriptor: async () => {},
}));
vi.mock('./audioCache', () => ({
  PARTIAL_SUFFIX: '.partial',
  getCacheDirectory: () => ({}),
  maintainAudioCache() {},
  touchCacheEntry() {},
}));

const track = (name: string) => `content://${name}`;
const settle = () => vi.advanceTimersByTimeAsync(1000);

async function setup() {
  vi.resetModules();
  const { audioEngine } = await import('./audioEngine');
  const element = { plays: 0 };

  // Stands in for the native <Audio> element, which loads once it has a source.
  let attached: string | null = null;
  const intents: boolean[] = [];
  audioEngine.subscribe(() => {
    const { sourceUri, wantsPlay } = audioEngine.getSnapshot();
    intents.push(wantsPlay);
    if (sourceUri === attached) return;
    attached = sourceUri;
    if (!sourceUri) return;
    queueMicrotask(() =>
      audioEngine.handleLoaded({
        play: () => {
          element.plays += 1;
          audioEngine.handlePlayState(true);
        },
        pause: () => audioEngine.handlePlayState(false),
        seekToTime() {},
      } as never),
    );
  });

  const playing = async () => {
    await audioEngine.load(track('a'));
    await settle();
    intents.length = 0;
  };
  const state = () => audioEngine.getSnapshot();
  return { audioEngine, element, intents, playing, state };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('__DEV__', false);
  system.outputs = [];
});
afterEach(() => vi.useRealTimers());

describe('play intent', () => {
  it('does not change while tracks load', async () => {
    const t = await setup();
    await t.playing();
    for (const name of ['b', 'c', 'd']) {
      void t.audioEngine.load(track(name), { skip: true });
      await vi.advanceTimersByTimeAsync(50);
    }
    await settle();
    expect(t.intents.length).toBeGreaterThan(0);
    expect(t.intents.every(Boolean)).toBe(true);
    expect(t.state().isPlaying).toBe(true);
  });

  it('takes a tap during loading and honors it when ready', async () => {
    const t = await setup();
    await t.playing();
    const plays = t.element.plays;
    const loading = t.audioEngine.load(track('b'));
    await t.audioEngine.togglePlayback();
    expect(t.state().wantsPlay).toBe(false);
    await loading;
    await settle();
    expect(t.state().isPlaying).toBe(false);
    expect(t.element.plays).toBe(plays);
  });

  it('plays when tapped twice during loading', async () => {
    const t = await setup();
    await t.playing();
    const loading = t.audioEngine.load(track('b'));
    await t.audioEngine.togglePlayback();
    await t.audioEngine.togglePlayback();
    expect(t.state().wantsPlay).toBe(true);
    await loading;
    await settle();
    expect(t.state().isPlaying).toBe(true);
  });

  it('stays on across a natural track end', async () => {
    const t = await setup();
    await t.playing();
    t.audioEngine.handleEnded();
    expect(t.state().wantsPlay).toBe(true);
  });

  it('turns off at the end of the queue', async () => {
    const t = await setup();
    await t.playing();
    t.audioEngine.handleEnded();
    t.audioEngine.endQueue();
    expect(t.state().wantsPlay).toBe(false);
  });

  it('turns off on a playback error', async () => {
    const t = await setup();
    await t.playing();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    t.audioEngine.handleError(new Error('unreadable'));
    expect(t.state().wantsPlay).toBe(false);
  });

  it('follows losing and regaining audio focus, also mid-load', async () => {
    const t = await setup();
    await t.playing();
    const loading = t.audioEngine.load(track('b'));
    t.audioEngine.handleInterruption({ type: 'began' });
    expect(t.state().wantsPlay).toBe(false);
    await loading;
    await settle();
    expect(t.state().isPlaying).toBe(false);
    t.audioEngine.handleInterruption({ type: 'ended', shouldResume: true });
    await settle();
    expect(t.state().isPlaying).toBe(true);
  });

  it('turns off when headphones are unplugged mid-load', async () => {
    system.outputs = [{ id: '1', category: 'Wired Headphones' }];
    const t = await setup();
    await t.playing();
    const loading = t.audioEngine.load(track('b'));
    system.outputs = [];
    system.routeChanged?.({ reason: 'OldDeviceUnavailable' });
    await loading;
    await settle();
    expect(t.state().wantsPlay).toBe(false);
    expect(t.state().isPlaying).toBe(false);
  });
});

describe('unplugging headphones', () => {
  // What a Pixel lists with nothing plugged in.
  const phoneOutputs = [
    { id: '2', category: 'Built-in Earpiece' },
    { id: '3', category: 'Built-in Speaker' },
    { id: '14', category: 'Other (18)' },
    { id: '4', category: 'Other (24)' },
  ];

  for (const category of [
    'Wired Headset',
    'Wired Headphones',
    'USB Headset',
    'Bluetooth A2DP',
  ]) {
    it(`pauses when the ${category} goes away`, async () => {
      system.outputs = [...phoneOutputs, { id: '30', category }];
      const t = await setup();
      await t.playing();
      system.outputs = phoneOutputs;
      system.routeChanged?.({ reason: 'OldDeviceUnavailable' });
      await settle();
      expect(t.state().wantsPlay).toBe(false);
    });
  }
});

describe('previous while loading', () => {
  it('reads a track that is still loading as position 0', async () => {
    const t = await setup();
    await t.playing();
    const { sourceUri, sourceGeneration } = t.state();
    t.audioEngine.handlePositionChange(sourceUri, sourceGeneration, 40);
    expect(t.audioEngine.getHeardSeconds()).toBe(40);
    const loading = t.audioEngine.load(track('b'), { startAtSeconds: 90 });
    expect(t.audioEngine.getHeardSeconds()).toBe(0);
    await loading;
    await settle();
    expect(t.audioEngine.getHeardSeconds()).toBe(90);
  });
});
