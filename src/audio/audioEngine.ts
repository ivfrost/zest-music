import * as Crypto from 'expo-crypto';
import { type Directory, File } from 'expo-file-system';
import { Platform } from 'react-native';
import {
  AudioContext,
  type AudioDeviceList,
  AudioManager,
  type AudioTagHandle,
  type MediaElementAudioSourceNode,
  getAudioDuration,
} from 'react-native-audio-api';
import {
  closeSafFileDescriptor,
  openSafFileDescriptor,
} from '../../modules/saf-file-descriptor';
import {
  PARTIAL_SUFFIX,
  getCacheDirectory,
  maintainAudioCache,
  touchCacheEntry,
} from './audioCache';

/** A skip this soon after the previous one is part of a burst. */
const SKIP_BURST_MS = 350;
/** How long a burst must pause before the track it landed on loads. */
const SKIP_SETTLE_MS = 220;

/** Output categories that are the phone itself. Everything else is external. */
/**
 * Outputs someone can listen on privately or connect. Listed by name because a
 * phone also reports outputs that are always there, such as telephony and
 * "speaker safe", as `Other (type)`. The numbers are Android's device types.
 */
const EXTERNAL_OUTPUTS = new Set([
  'Wired Headset',
  'Wired Headphones',
  'Bluetooth A2DP',
  'Bluetooth SCO',
  'Bluetooth LE Headset',
  'Bluetooth LE Speaker',
  'USB Device',
  'USB Headset',
  'USB Accessory',
  'Other (5)', // line, analog
  'Other (6)', // line, digital
  'Other (9)', // HDMI
  'Other (23)', // hearing aid
]);

interface PlaybackState {
  /** The library URI (often a SAF content:// URI) shown in the UI. */
  currentUri: string | null;
  /** The playable local URI handed to the native Audio element. */
  sourceUri: string | null;
  /** Bumped to rebuild the native source node for the same `sourceUri`. */
  sourceGeneration: number;
  isPlaying: boolean;
  /**
   * Whether playback should be running. Controls show this: unlike `isPlaying`
   * it holds while a track loads, and only commands and real stops change it.
   */
  wantsPlay: boolean;
  isLoading: boolean;
  currentTime: number;
  duration: number;
}

/**
 * Plays audio through react-native-audio-api's Audio element, routed through
 * the equalizer graph.
 *
 * The native file source only accepts filesystem paths. A SAF `content://` URI
 * is opened as a file descriptor and played through `/proc/self/fd/<fd>` when
 * the provider allows it. Otherwise the engine copies it into the cache once. Audio
 * streams instead of decoding in full, so long and large files stay playable
 * without a large memory footprint.
 */
class AudioEngine {
  readonly audioContext = new AudioContext({ latencyHint: 'playback' });

  private readonly eq: ReturnType<AudioContext['createBiquadFilter']>;
  private handle: AudioTagHandle | null = null;
  private mediaSource: MediaElementAudioSourceNode | null = null;
  private loadId = 0;
  private lastSkipAt = Number.NEGATIVE_INFINITY;
  /** The load waiting for a burst to end. A newer load or stop outdates it. */
  private settlingLoadId = -1;
  private endedNaturally = false;
  private state: PlaybackState = {
    currentUri: null,
    sourceUri: null,
    sourceGeneration: 0,
    isPlaying: false,
    wantsPlay: false,
    isLoading: false,
    currentTime: 0,
    duration: 0,
  };
  /** Cached so `useSyncExternalStore` sees a stable object between ticks. */
  private sourceSnapshot: {
    uri: string;
    generation: number;
  } | null = null;
  private listeners = new Set<() => void>();
  private readonly playedListeners = new Set<(uri: string) => void>();
  private readonly cacheJobs = new Map<string, Promise<string>>();
  /**
   * Opened SAF descriptors for tracks likely to play next. Reusing one skips
   * open + duration probe on rapid skips.
   */
  private readonly prewarmedSources = new Map<
    string,
    { sourceUri: string; handle: number }
  >();
  private readonly prewarmJobs = new Map<string, Promise<void>>();
  /** Durations already probed while validating a descriptor source. */
  private readonly knownDurations = new Map<string, number>();
  private playReported = false;
  private pendingStartAt = 0;
  private autoplayOnLoad = true;
  private resumeAfterInterruption = false;
  /** Open SAF descriptor for the current track, if the provider supplied one. */
  private fdHandle: number | null = null;
  /**
   * A descriptor path is only accepted after the native decoder can read it.
   * When it cannot, copies remain the only playable source.
   */
  private fdSourceStatus: 'unknown' | 'usable' | 'unusable' = 'unknown';
  /** In-flight output restart, shared by every recovery trigger. */
  private outputRestart: Promise<void> | null = null;
  /** Connected headphones, speakers and the like, by device id. */
  private externalOutputs = new Set<string>();
  /** Serializes device snapshots so overlapping route events compare cleanly. */
  private deviceRefresh: Promise<void> = Promise.resolve();

  constructor() {
    this.eq = this.audioContext.createBiquadFilter();
    this.eq.type = 'peaking';
    this.eq.frequency.value = 1000;
    this.eq.Q.value = 1;
    this.eq.gain.value = 0;
    this.eq.connect(this.audioContext.destination);

    // The native output driver stops rendering when its AAudio stream dies
    // (device removal, USB DAC suspend, OS mutation of the stream) and reports
    // it here. No `Audio` event fires for this, so without a resume the graph
    // stays silent while the UI keeps showing playback.
    this.audioContext.onerror = () => {
      console.warn('[Audio] Output stream failed, restarting');
      void this.restartOutput();
    };

    // Route changes (headphones, USB DACs, speaker handoff) can also leave the
    // driver stopped. Resuming is a no-op while it is healthy.
    AudioManager.addSystemEventListener('routeChange', event => {
      if (__DEV__) console.info('[Audio] Output route changed', event.reason);
      void this.restartOutput();
      this.trackOutputDevices(event.reason);
    });

    void this.trackOutputDevices();
  }

  /**
   * Pauses when the last external output disappears, so unplugging headphones
   * does not keep playing through the phone speaker. Plugging a device in does
   * not interrupt playback, and the native stream follows the new route.
   */
  private trackOutputDevices(reason?: string) {
    this.deviceRefresh = this.deviceRefresh
      .then(async () => {
        let outputs: AudioDeviceList;
        try {
          outputs = (await AudioManager.getDevicesInfo()).availableOutputs;
        } catch (error) {
          if (__DEV__) {
            console.warn('[Audio] Could not read output devices', error);
          }
          return;
        }

        if (Platform.OS === 'ios') {
          // AVAudioSession reports losing the active route as this reason.
          if (reason === 'OldDeviceUnavailable' && this.state.wantsPlay) {
            if (__DEV__) console.info('[Audio] Output route lost, pausing');
            this.releaseOutputFocus();
            this.pause();
          }
          return;
        }

        const external = new Set(
          outputs
            .filter(output => EXTERNAL_OUTPUTS.has(output.category))
            .map(output => output.id),
        );
        const lostLastExternal =
          this.externalOutputs.size > 0 && external.size === 0;
        this.externalOutputs = external;

        if (lostLastExternal && this.state.wantsPlay) {
          if (__DEV__) {
            console.info('[Audio] External output disconnected, pausing');
          }
          this.releaseOutputFocus();
          this.pause();
        }
      })
      .catch(error => {
        console.warn('[Audio] Could not update output devices', error);
      });
  }

  /** Reopens the native output stream after a driver failure or route change. */
  private async restartOutput(): Promise<void> {
    if (this.outputRestart) return this.outputRestart;

    this.outputRestart = this.audioContext
      .resume()
      .catch(error => {
        console.error('[Audio] Could not restart audio output', error);
      })
      .finally(() => {
        this.outputRestart = null;
      });

    return this.outputRestart;
  }

  /**
   * The engine requests audio focus when playback starts. Whichever app plays
   * next revokes a request made at launch, and the engine never re-requests it,
   * leaving playback without focus.
   */
  private requestOutputFocus() {
    try {
      AudioManager.observeAudioInterruptions('gain');
    } catch (error) {
      console.warn('[Audio] Could not request audio focus', error);
    }
  }

  private releaseOutputFocus() {
    try {
      AudioManager.observeAudioInterruptions(false);
    } catch (error) {
      console.warn('[Audio] Could not release audio focus', error);
    }
  }

  getSnapshot = (): PlaybackState => this.state;

  getSource = () => this.sourceSnapshot;

  getKnownDuration = (sourceUri: string): number | undefined =>
    this.knownDurations.get(sourceUri);

  getCurrentTime = (): number => this.state.currentTime;

  /** Events still arriving from a replaced source are dropped. */
  handlePositionChange = (
    sourceUri: string | null,
    generation: number,
    seconds: number,
  ) => {
    if (
      sourceUri === this.state.sourceUri &&
      generation === this.state.sourceGeneration &&
      Number.isFinite(seconds)
    ) {
      this.update({ currentTime: Math.max(0, seconds) });
    }
  };

  handleDurationChange = (sourceUri: string, duration: number) => {
    if (
      this.state.sourceUri === sourceUri &&
      Number.isFinite(duration) &&
      duration > 0
    ) {
      // Starting this late would finish the track at once.
      if (this.pendingStartAt > 0 && this.pendingStartAt >= duration - 3) {
        this.pendingStartAt = 0;
        this.update({ duration, currentTime: 0 });
        return;
      }

      this.update({ duration });
    }
  };

  seekTo = (seconds: number) => {
    const maximum = this.state.duration > 0 ? this.state.duration : seconds;
    const currentTime = Math.max(0, Math.min(seconds, maximum));
    this.handle?.seekToTime(currentTime);
  };

  /** Whether `uri` is the track that a seek would move right now. */
  canSeek = (uri: string | null): boolean =>
    this.handle !== null && this.state.currentUri === uri;

  /** How far into the track the listener is; a track still loading is at 0. */
  getHeardSeconds = (): number => (this.handle ? this.state.currentTime : 0);

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /**
   * Subscribe to the first actual start of playback for each loaded track.
   * Returns an unsubscribe function.
   */
  onTrackPlayed = (listener: (uri: string) => void) => {
    this.playedListeners.add(listener);
    return () => {
      this.playedListeners.delete(listener);
    };
  };

  private reportTrackPlayed() {
    if (this.playReported) return;

    const uri = this.state.currentUri;
    if (!uri) return;

    this.playReported = true;
    for (const listener of this.playedListeners) listener(uri);
  }

  private update(partial: Partial<PlaybackState>) {
    const previous = this.state;
    const next = { ...previous, ...partial };

    if (
      next.currentUri === previous.currentUri &&
      next.sourceUri === previous.sourceUri &&
      next.sourceGeneration === previous.sourceGeneration &&
      next.isPlaying === previous.isPlaying &&
      next.wantsPlay === previous.wantsPlay &&
      next.isLoading === previous.isLoading &&
      next.currentTime === previous.currentTime &&
      next.duration === previous.duration
    ) {
      return;
    }

    this.state = next;
    if (
      next.sourceUri !== previous.sourceUri ||
      next.sourceGeneration !== previous.sourceGeneration
    ) {
      this.sourceSnapshot = next.sourceUri
        ? { uri: next.sourceUri, generation: next.sourceGeneration }
        : null;
    }
    for (const listener of this.listeners) {
      listener();
    }
  }

  /**
   * Prepares a track and starts it. With `announce: false`, the current track
   * stays on screen until this one is ready. This avoids flicker when a queued
   * file is gone.
   *
   * With `skip: true`, a track change that follows another within a moment is
   * announced at once but loads only when the skipping pauses, so songs passed
   * over are never opened, played or counted.
   */
  async load(
    uri: string,
    options: {
      autoplay?: boolean;
      startAtSeconds?: number;
      announce?: boolean;
      skip?: boolean;
    } = {},
  ) {
    const {
      autoplay = true,
      startAtSeconds = 0,
      announce = true,
      skip = false,
    } = options;
    const loadId = ++this.loadId;
    let inBurst = false;
    if (skip) {
      const now = Date.now();
      inBurst = now - this.lastSkipAt < SKIP_BURST_MS;
      this.lastSkipAt = now;
    }
    this.endedNaturally = false;
    this.playReported = false;
    this.pendingStartAt = Math.max(0, startAtSeconds);
    this.autoplayOnLoad = autoplay;
    this.releaseSource();
    this.update({ wantsPlay: autoplay });
    if (announce) {
      this.update({
        currentUri: uri,
        sourceUri: null,
        isPlaying: false,
        isLoading: true,
        currentTime: this.pendingStartAt,
        duration: 0,
      });
    }

    if (inBurst) {
      this.settlingLoadId = loadId;
      await new Promise(resolve => setTimeout(resolve, SKIP_SETTLE_MS));
      if (loadId !== this.loadId) return;
      this.settlingLoadId = -1;
    }

    try {
      const sourceUri = await this.resolveSource(uri, loadId);
      if (loadId !== this.loadId || !sourceUri) return;
      this.update({ currentUri: uri, sourceUri });
    } catch (error) {
      if (loadId !== this.loadId) return;
      if (announce) {
        console.error('[Audio] Could not prepare track', { uri, error });
        this.update({
          currentUri: null,
          isPlaying: false,
          wantsPlay: false,
          isLoading: false,
        });
      }
      throw error;
    }
  }

  /** The Audio element calls this once its file source is ready. */
  handleLoaded = (handle: AudioTagHandle | null) => {
    if (!handle) return;
    this.handle = handle;

    if (!this.mediaSource) {
      try {
        this.mediaSource = this.audioContext.createMediaElementSource(handle);
        this.mediaSource.connect(this.eq);
      } catch (error) {
        console.error('[Audio] Could not route audio through equalizer', error);
      }
    }

    if (this.pendingStartAt > 0) {
      handle.seekToTime(this.pendingStartAt);
      this.update({ currentTime: this.pendingStartAt });
      this.pendingStartAt = 0;
    }

    if (this.autoplayOnLoad) {
      this.update({ isPlaying: true, isLoading: false });
      this.requestOutputFocus();
      handle.play();
    } else {
      this.update({ isPlaying: false, isLoading: false });
    }
  };

  handlePlayState = (isPlaying: boolean) => {
    this.update({ isPlaying });
    if (isPlaying) this.reportTrackPlayed();
  };

  handleLoading = (isLoading: boolean) => {
    this.update({ isLoading });
  };

  handleEnded = (): boolean => {
    if (this.endedNaturally) return false;

    // Guard a duplicate `ended` until the queue advances, and drop the old
    // adapter so the next source is routed through the equalizer.
    this.endedNaturally = true;
    this.playReported = false;
    this.mediaSource?.disconnect();
    this.mediaSource = null;
    this.handle?.seekToTime(0);
    this.update({ isPlaying: false, isLoading: false, currentTime: 0 });
    return true;
  };

  handleError = (error: Error) => {
    console.error('[Audio] Playback error', error);
    this.releaseOutputFocus();
    this.autoplayOnLoad = false;
    this.update({ isPlaying: false, wantsPlay: false, isLoading: false });
  };

  async play() {
    // Replaying an ended track must be able to end again and advance the queue.
    this.endedNaturally = false;
    if (!this.handle) {
      // Still preparing the source: play once it loads.
      if (this.state.isLoading) {
        this.autoplayOnLoad = true;
        this.update({ wantsPlay: true });
      }
      return;
    }

    this.requestOutputFocus();
    this.handle.play();
    this.update({ isPlaying: true, wantsPlay: true });
  }

  pause() {
    this.handle?.pause();
    // A source still being prepared must not start once it is ready.
    if (!this.handle) this.autoplayOnLoad = false;
    this.update({ isPlaying: false, wantsPlay: false });
  }

  stop() {
    this.loadId += 1;
    this.playReported = false;
    this.releaseOutputFocus();
    this.handle?.pause();
    this.handle?.seekToTime(0);
    this.releaseSource();
    this.releaseFileDescriptor();
    this.pendingStartAt = 0;
    this.update({
      currentUri: null,
      sourceUri: null,
      isPlaying: false,
      wantsPlay: false,
      isLoading: false,
      currentTime: 0,
      duration: 0,
    });
  }

  /** Nothing follows the track that ended. */
  endQueue() {
    this.update({ isPlaying: false, wantsPlay: false });
  }

  /** Another app took audio focus, or gave it back. */
  handleInterruption(event: { type: string; shouldResume?: boolean }) {
    if (event.type === 'began') {
      this.resumeAfterInterruption = this.state.wantsPlay;
      if (this.state.wantsPlay) this.pause();
    } else if (event.type === 'ended' && event.shouldResume) {
      if (this.resumeAfterInterruption && !this.state.wantsPlay) {
        void this.play();
      }
    }
  }

  async togglePlayback() {
    if (this.state.wantsPlay) {
      this.pause();
    } else {
      await this.play();
    }
  }

  async startOver() {
    this.endedNaturally = false;
    this.pendingStartAt = 0;
    this.requestOutputFocus();

    if (!this.handle) {
      // Still preparing the source: start from zero once it loads.
      if (this.state.isLoading) {
        this.autoplayOnLoad = true;
        this.update({ wantsPlay: true, currentTime: 0 });
      }
      return;
    }

    this.handle.seekToTime(0);
    this.handle.play();
    this.update({ isPlaying: true, wantsPlay: true, currentTime: 0 });
  }

  /**
   * Restarts the current track by rebuilding its native source node from the
   * already-resolved path. An ended node is disabled and its decoder stopped, so
   * it cannot be rewound in place. This avoids re-opening the SAF descriptor or
   * re-running the cache lookup that a full `load()` would do.
   */
  replay(): boolean {
    if (!this.state.sourceUri) return false;

    this.loadId += 1;
    this.endedNaturally = false;
    this.playReported = false;
    this.pendingStartAt = 0;
    this.autoplayOnLoad = true;
    this.releaseSource();
    this.update({
      sourceGeneration: this.state.sourceGeneration + 1,
      isPlaying: false,
      wantsPlay: true,
      isLoading: true,
      currentTime: 0,
    });
    return true;
  }

  private releaseSource() {
    this.handle = null;
    // A MediaElementAudioSourceNode stays attached to the audio graph until it is
    // disconnected. Dropping the reference alone leaked one source per skip.
    const mediaSource = this.mediaSource;
    this.mediaSource = null;
    if (!mediaSource) return;
    try {
      mediaSource.disconnect();
    } catch (error) {
      if (__DEV__) {
        console.warn('[Audio] Could not disconnect previous source', error);
      }
    }
  }

  /**
   * Picks the cheapest playable source for a track: a prewarmed descriptor when
   * present, otherwise an open descriptor the native decoder can read, or a
   * cached copy. Returns null when a newer load superseded this one.
   */
  private async resolveSource(
    uri: string,
    loadId: number,
  ): Promise<string | null> {
    if (loadId !== this.loadId) return null;
    let prewarmed = this.prewarmedSources.get(uri);
    if (
      !prewarmed &&
      uri.startsWith('content://') &&
      this.fdSourceStatus !== 'unusable'
    ) {
      const warming = this.prewarmJobs.get(uri);
      if (warming) {
        await warming;
        if (loadId !== this.loadId) return null;
        prewarmed = this.prewarmedSources.get(uri);
      }
    }
    if (prewarmed) {
      this.prewarmedSources.delete(uri);
      if (loadId !== this.loadId) {
        void closeSafFileDescriptor(prewarmed.handle);
        return null;
      }
      const previous = this.fdHandle;
      this.fdHandle = prewarmed.handle;
      this.fdSourceStatus = 'usable';
      if (previous != null && previous !== prewarmed.handle) {
        void closeSafFileDescriptor(previous);
      }
      return prewarmed.sourceUri;
    }

    if (uri.startsWith('content://') && this.fdSourceStatus !== 'unusable') {
      const descriptor = await openSafFileDescriptor(uri);
      if (loadId !== this.loadId) {
        if (descriptor) void closeSafFileDescriptor(descriptor.handle);
        return null;
      }
      if (descriptor) {
        const sourceUri = `file://${descriptor.path}`;
        const usable = await this.canPlayDescriptor(sourceUri, descriptor.size);
        if (loadId !== this.loadId) {
          void closeSafFileDescriptor(descriptor.handle);
          return null;
        }
        if (usable) {
          const previous = this.fdHandle;
          this.fdHandle = descriptor.handle;
          this.fdSourceStatus = 'usable';
          if (previous != null) void closeSafFileDescriptor(previous);
          return sourceUri;
        }

        this.fdSourceStatus = 'unusable';
        void closeSafFileDescriptor(descriptor.handle);
      }
    }

    const cached = await this.cacheSource(uri);
    if (loadId !== this.loadId) return null;
    return cached;
  }

  /**
   * The decoder accepts a path, but a SAF descriptor is not always a regular
   * file. Probing it before playback prevents a silent, permanently loading
   * track when the provider exposes a pipe instead.
   */
  private async canPlayDescriptor(
    sourceUri: string,
    size: number,
  ): Promise<boolean> {
    if (size <= 0) return false;

    try {
      const duration = await getAudioDuration(sourceUri);
      if (!Number.isFinite(duration) || duration <= 0) return false;
      this.knownDurations.set(sourceUri, duration);
      return true;
    } catch (error) {
      if (__DEV__) {
        console.warn('[Audio] SAF descriptor is not playable, using cache', {
          sourceUri,
          size,
          error,
        });
      }
      return false;
    }
  }

  private releaseFileDescriptor() {
    const handle = this.fdHandle;
    this.fdHandle = null;
    if (handle != null) void closeSafFileDescriptor(handle);
  }

  /**
   * Warms the next track so a skip starts faster. With SAF descriptors it keeps
   * an opened, probed descriptor ready to reuse; otherwise it warms the cached
   * copy. This never throws.
   */
  async prefetch(uri: string): Promise<void> {
    // Neighbors of a track that is only being passed over are wasted work.
    if (this.settlingLoadId === this.loadId) return;

    if (uri.startsWith('content://') && this.fdSourceStatus !== 'unusable') {
      if (uri === this.state.currentUri || this.prewarmedSources.has(uri)) {
        return;
      }
      const running = this.prewarmJobs.get(uri);
      if (running) {
        await running;
        return;
      }
      const job = this.prewarmDescriptor(uri);
      this.prewarmJobs.set(uri, job);
      try {
        await job;
      } finally {
        if (this.prewarmJobs.get(uri) === job) this.prewarmJobs.delete(uri);
      }
      return;
    }

    try {
      await this.cacheSource(uri);
    } catch (error) {
      if (__DEV__)
        console.warn('[Audio] Could not prefetch track', { uri, error });
    }
  }

  /** Opens and probes a neighbor descriptor, keeping at most four handles. */
  private async prewarmDescriptor(uri: string): Promise<void> {
    try {
      const descriptor = await openSafFileDescriptor(uri);
      if (!descriptor) {
        await this.cacheSource(uri);
        return;
      }
      if (this.prewarmedSources.has(uri)) {
        void closeSafFileDescriptor(descriptor.handle);
        return;
      }
      const sourceUri = `file://${descriptor.path}`;
      const usable = await this.canPlayDescriptor(sourceUri, descriptor.size);
      if (!usable) {
        void closeSafFileDescriptor(descriptor.handle);
        await this.cacheSource(uri);
        return;
      }
      if (this.prewarmedSources.has(uri)) {
        void closeSafFileDescriptor(descriptor.handle);
        return;
      }
      while (this.prewarmedSources.size >= 4) {
        const oldest = this.prewarmedSources.keys().next().value;
        if (oldest === undefined) break;
        const entry = this.prewarmedSources.get(oldest);
        this.prewarmedSources.delete(oldest);
        if (entry) void closeSafFileDescriptor(entry.handle);
      }
      this.prewarmedSources.set(uri, {
        sourceUri,
        handle: descriptor.handle,
      });
    } catch (error) {
      if (__DEV__)
        console.warn('[Audio] Could not prewarm track', { uri, error });
    }
  }

  /**
   * Resolves a playable local URI, sharing one copy between concurrent callers
   * so prefetch and a fast skip cannot duplicate the same SAF read.
   */
  private cacheSource(uri: string): Promise<string> {
    if (!uri.startsWith('content://')) return Promise.resolve(uri);

    const existing = this.cacheJobs.get(uri);
    if (existing) return existing;

    const job = this.prepareCache(uri).finally(() => {
      if (this.cacheJobs.get(uri) === job) this.cacheJobs.delete(uri);
    });
    this.cacheJobs.set(uri, job);
    return job;
  }

  private async prepareCache(uri: string): Promise<string> {
    const directory = getCacheDirectory();
    if (!directory.exists) {
      directory.create({ intermediates: true, idempotent: true });
    }

    // Keyed on the URI alone so a cached copy is still findable once its source
    // disappears, e.g. after its folder is removed from the library.
    const hash = await Crypto.digestStringAsync(
      Crypto.CryptoDigestAlgorithm.SHA256,
      uri,
    );
    const key = hash.slice(0, 32);

    const source = new File(uri);
    let expectedSize = 0;
    try {
      expectedSize = source.size;
    } catch {
      // Some providers cannot report a size. Fall back to checking for emptiness.
    }

    const cached = this.findCachedFile(directory, key);
    if (cached && this.isUsableCacheFile(cached, expectedSize)) {
      void touchCacheEntry(cached);
      return cached.uri;
    }
    if (cached) {
      // A truncated copy used to be reused forever, stalling playback at 0:00.
      try {
        cached.delete();
      } catch (error) {
        console.warn('[Audio] Could not discard broken cache entry', {
          name: cached.name,
          error,
        });
      }
    }

    // Keep only a safe extension: the source name can contain characters that
    // are illegal in a file:// URI (e.g. "&", "[", "]"), and it may already be
    // percent-encoded.
    const extension = /\.[A-Za-z0-9]{1,8}$/.exec(source.name ?? '')?.[0] ?? '';
    const destination = new File(directory, `${key}${extension}`);
    const partial = new File(directory, `${key}${extension}${PARTIAL_SUFFIX}`);

    if (__DEV__) console.info('[Audio] Caching track for streaming', { uri });
    try {
      if (partial.exists) partial.delete();
      await source.copy(partial);

      const size = partial.size;
      if (size <= 0 || (expectedSize > 0 && size !== expectedSize)) {
        throw new Error(
          `Incomplete cache copy: ${size} of ${expectedSize} bytes`,
        );
      }

      // Move only once complete, so a lookup can never observe a partial file.
      await partial.move(destination, { overwrite: true });
    } catch (error) {
      try {
        if (partial.exists) partial.delete();
      } catch {
        // Maintenance removes stale partial files if this also fails.
      }
      throw error;
    }

    if (__DEV__)
      console.info('[Audio] Cached track', { sourceUri: destination.uri });
    void touchCacheEntry(destination);
    void maintainAudioCache({ pinnedName: destination.name });

    return destination.uri;
  }

  private isUsableCacheFile(file: File, expectedSize: number): boolean {
    try {
      const size = file.size;
      if (size <= 0) return false;
      return expectedSize <= 0 || size === expectedSize;
    } catch {
      return false;
    }
  }

  /** Cached names are `<uri hash><extension>`, so match on the hash prefix. */
  private findCachedFile(directory: Directory, key: string): File | null {
    for (const entry of directory.list()) {
      if (!(entry instanceof File)) continue;
      if (entry.name.endsWith(PARTIAL_SUFFIX)) continue;
      if (entry.name.startsWith(key)) return entry;
    }
    return null;
  }
}

export const audioEngine = new AudioEngine();
