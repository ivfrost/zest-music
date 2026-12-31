import { type ApiDeps, type ApiResult, createApi } from './api';
import type { RemoteFavorite } from './importFavorites';
import {
  type TrackInfo,
  buildListen,
  isSubmittable,
  trackKey,
} from './payload';
import type {
  FeedbackRow,
  ListenBrainzStore,
  PendingListen,
  Recommendation,
} from './store';

const LISTEN_BATCH = 100;
const FIRST_RETRY_MS = 30_000;
const MAX_RETRY_MS = 15 * 60_000;
export const OFFER_AT_FAVORITES = 3;
const RECOMMENDATION_COUNT = 100;
const FEEDBACK_PAGE = 100;
/** Stops a server that never reports the end. */
const MAX_FEEDBACK_PAGES = 100;
/** Floors for what the user can trigger by hand, to spare their servers. */
export const SYNC_COOLDOWN_MS = 60 * 1000;
const FORCED_REFRESH_MIN_AGE_MS = 10 * 60 * 1000;
const RECOMMENDATION_MAX_AGE_MS = 12 * 60 * 60 * 1000;

export type TokenStore = {
  get(): Promise<string | null>;
  set(token: string): Promise<void>;
  delete(): Promise<void>;
};

export type SyncDeps = ApiDeps & {
  store: ListenBrainzStore;
  tokens: TokenStore;
  clientVersion: string;
  /** Returns a canceller. Used for retry backoff. */
  schedule: (task: () => void, ms: number) => () => void;
};

export type SyncStatus = {
  connected: boolean;
  username: string | null;
  paused: boolean;
  authError: boolean;
  pendingListens: number;
  pendingFavorites: number;
  unmatchedFavorites: number;
  /** HTTP status of the last failed send; 0 when nothing answered. */
  lastError: number | null;
  /** A send is running, whether started by the user or by the app. */
  sending: boolean;
};

export type ConnectResult =
  | { ok: true; username: string }
  | { ok: false; reason: 'invalid' | 'network' };

export type FavoritesResult =
  | { ok: true; favorites: RemoteFavorite[] }
  | { ok: false; reason: 'unavailable' | 'failed' };

/** Thrown inside a flush to stop it; the queue is kept. */
class StopFlush {
  constructor(readonly retryAfterMs: number | null) {}
}

function field(value: unknown, key: string): unknown {
  return value && typeof value === 'object'
    ? (value as Record<string, unknown>)[key]
    : undefined;
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value ? value : null;
}

export function createListenBrainzSync(deps: SyncDeps) {
  const { store, tokens } = deps;
  const request = createApi(deps);
  const listeners = new Set<() => void>();
  let abort = new AbortController();
  let flushing: Promise<void> | null = null;
  let again = false;
  let nextSyncAt = 0;
  let timedOut = false;
  let retryMs = FIRST_RETRY_MS;
  let cancelRetry: (() => void) | null = null;

  const read = (): SyncStatus => {
    const username = store.getMeta('username');
    return {
      connected: username !== null,
      username,
      paused: store.getMeta('paused') === '1',
      authError: store.getMeta('authError') === '1',
      pendingListens: store.countPendingListens(),
      pendingFavorites: store.countFeedback('pending'),
      unmatchedFavorites: store.countFeedback('unresolved'),
      sending: flushing !== null,
      lastError: store.getMeta('lastError')
        ? Number(store.getMeta('lastError'))
        : null,
    };
  };
  let status = read();
  const emit = () => {
    status = read();
    for (const listener of listeners) listener();
  };

  /** Stops anything in flight; nothing from the old run may write or send. */
  const halt = () => {
    abort.abort();
    abort = new AbortController();
    cancelRetry?.();
    cancelRetry = null;
  };

  const canSend = () =>
    store.getMeta('username') !== null &&
    store.getMeta('paused') !== '1' &&
    store.getMeta('authError') !== '1';

  /** Remembers why a send failed. Only the status is kept. */
  const fail = (status: number, retryAfterMs: number | null) => {
    store.setMeta('lastError', String(status));
    return new StopFlush(retryAfterMs);
  };

  /** Turns a response into success, a permanent rejection, or a stop. */
  const call = async (
    signal: AbortSignal,
    token: string,
    path: string,
    body?: unknown,
  ): Promise<ApiResult> => {
    const result = await request({ path, token, body, signal });
    if (signal.aborted) throw new StopFlush(null);
    if (result.status === 401) {
      store.setMeta('authError', '1');
      throw new StopFlush(null);
    }
    if (result.status === 0 || result.status >= 500) {
      throw fail(result.status, retryMs);
    }
    if (result.status === 429) {
      throw fail(result.status, result.retryAfterMs);
    }
    return result;
  };

  const submit = async (
    signal: AbortSignal,
    token: string,
    batch: PendingListen[],
  ): Promise<void> => {
    const result = await call(signal, token, '/1/submit-listens', {
      listen_type: batch.length === 1 ? 'single' : 'import',
      payload: batch.map(item => buildListen(item, deps.clientVersion)),
    });
    if (result.status !== 200) {
      // Split a rejected batch to isolate the bad listen, then drop only it.
      if (batch.length > 1) {
        const half = Math.ceil(batch.length / 2);
        await submit(signal, token, batch.slice(0, half));
        await submit(signal, token, batch.slice(half));
        return;
      }
      if (result.status !== 400) throw fail(result.status, retryMs);
    }
    for (const item of batch) {
      if (result.status !== 200) {
        store.markListenSkipped(item.playLogId);
        continue;
      }
      store.markListenSent(item.playLogId);
      store.retryUnresolved(item.artist, item.title);
    }
  };

  const flushListens = async (signal: AbortSignal, token: string) => {
    for (;;) {
      const pending = store.pendingListens(LISTEN_BATCH);
      if (pending.length === 0) return;
      const sendable = pending.filter(isSubmittable);
      for (const item of pending) {
        if (!isSubmittable(item)) store.markListenSkipped(item.playLogId);
      }
      if (sendable.length > 0) await submit(signal, token, sendable);
    }
  };

  const resolveIds = async (
    signal: AbortSignal,
    token: string,
    row: FeedbackRow,
    msids: () => Promise<Map<string, string>>,
  ) => {
    if (row.recordingMbid || row.recordingMsid) return;
    const query = new URLSearchParams({
      artist_name: row.artist,
      recording_name: row.title,
    });
    const lookup = await call(
      signal,
      token,
      `/1/metadata/lookup/?${query.toString()}`,
    );
    row.recordingMbid =
      lookup.status === 200 ? text(field(lookup.body, 'recording_mbid')) : null;
    if (!row.recordingMbid) {
      row.recordingMsid =
        (await msids()).get(trackKey(row.artist, row.title)) ?? null;
    }
    store.setFeedbackIds(row);
  };

  const flushFeedback = async (signal: AbortSignal, token: string) => {
    let recent: Map<string, string> | null = null;
    const msids = async () => {
      if (recent) return recent;
      recent = new Map();
      const user = encodeURIComponent(store.getMeta('username') ?? '');
      const result = await call(
        signal,
        token,
        `/1/user/${user}/listens?count=100`,
      );
      const listens = field(field(result.body, 'payload'), 'listens');
      for (const listen of Array.isArray(listens) ? listens : []) {
        const meta = field(listen, 'track_metadata');
        const artist = text(field(meta, 'artist_name'));
        const title = text(field(meta, 'track_name'));
        const msid =
          text(field(listen, 'recording_msid')) ??
          text(field(field(meta, 'additional_info'), 'recording_msid'));
        if (artist && title && msid) recent.set(trackKey(artist, title), msid);
      }
      return recent;
    };

    for (const row of store.pendingFeedback()) {
      await resolveIds(signal, token, row, msids);
      if (!row.recordingMbid && !row.recordingMsid) {
        store.finishFeedback(row, 'unresolved');
        continue;
      }
      const result = await call(
        signal,
        token,
        '/1/feedback/recording-feedback',
        {
          ...(row.recordingMbid
            ? { recording_mbid: row.recordingMbid }
            : { recording_msid: row.recordingMsid }),
          score: row.score,
        },
      );
      if (result.status === 200) store.finishFeedback(row, 'sent');
      else if (result.status === 400) store.finishFeedback(row, 'unresolved');
      else throw fail(result.status, retryMs);
    }
  };

  const runFlush = async () => {
    do {
      again = false;
      if (!canSend()) return;
      const signal = abort.signal;
      const token = await tokens.get();
      // Halted while reading: go round again if another flush was asked for.
      if (signal.aborted) continue;
      if (!token) return;
      try {
        await flushListens(signal, token);
        await flushFeedback(signal, token);
        retryMs = FIRST_RETRY_MS;
        store.setMeta('lastError', null);
      } catch (error) {
        if (!(error instanceof StopFlush)) throw error;
        // Paused and resumed mid-flush: the queued rerun must still happen.
        // A timed-out request gets one fresh try when more was queued.
        if (signal.aborted || (timedOut && again)) {
          timedOut = false;
          continue;
        }
        if (error.retryAfterMs !== null && !signal.aborted) {
          cancelRetry?.();
          cancelRetry = deps.schedule(() => void flush(), error.retryAfterMs);
          retryMs = Math.min(retryMs * 2, MAX_RETRY_MS);
        }
        return;
      }
    } while (again);
  };

  const fetchRecommendations = async (
    signal: AbortSignal,
    token: string,
  ): Promise<Recommendation[]> => {
    const user = encodeURIComponent(store.getMeta('username') ?? '');
    const result = await call(
      signal,
      token,
      `/1/cf/recommendation/user/${user}/recording?count=${RECOMMENDATION_COUNT}`,
    );
    // 204 and 404 both mean there is nothing for this user yet.
    if (result.status === 204 || result.status === 404) return [];
    if (result.status !== 200) throw new StopFlush(null);
    const entries = field(field(result.body, 'payload'), 'mbids');
    const scores = new Map<string, number>();
    for (const entry of Array.isArray(entries) ? entries : []) {
      const mbid = text(field(entry, 'recording_mbid'));
      if (mbid) scores.set(mbid, Number(field(entry, 'score')) || 0);
    }
    if (scores.size === 0) return [];

    const metadata = await call(signal, token, '/1/metadata/recording/', {
      recording_mbids: [...scores.keys()],
      inc: 'artist release',
    });
    if (metadata.status !== 200) throw new StopFlush(null);

    const items: Recommendation[] = [];
    for (const [mbid, score] of scores) {
      const info = field(metadata.body, mbid);
      const artist = field(info, 'artist');
      const credits = field(artist, 'artists');
      const first = Array.isArray(credits) ? credits[0] : undefined;
      const release = field(info, 'release');
      const title = text(field(field(info, 'recording'), 'name'));
      const artistName = text(field(artist, 'name'));
      if (!title || !artistName) continue;
      items.push({
        recordingMbid: mbid,
        score,
        title,
        artist: artistName,
        firstArtist: text(field(first, 'name')),
        release: text(field(release, 'name')),
        releaseMbid: text(field(release, 'mbid')),
        artistMbid: text(field(first, 'artist_mbid')),
        year: Number(field(release, 'year')) || null,
      });
    }
    return items;
  };

  /** One flush at a time; calls during a flush run it once more. */
  function flush(): Promise<void> {
    if (flushing) {
      again = true;
      if (request.abortStale()) timedOut = true;
      return flushing;
    }
    flushing = runFlush()
      // The error is not logged: it could carry listening data.
      .catch(() => console.warn('[ListenBrainz] Sync failed'))
      .finally(() => {
        flushing = null;
        emit();
      });
    emit();
    return flushing;
  }

  return {
    flush,
    getStatus: (): SyncStatus => status,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    /** Call only after the user agreed to connect. */
    async connect(rawToken: string): Promise<ConnectResult> {
      const token = rawToken.trim();
      if (!token) return { ok: false, reason: 'invalid' };
      const result = await request({ path: '/1/validate-token', token });
      const username = text(field(result.body, 'user_name'));
      if (field(result.body, 'valid') !== true || !username) {
        const invalid = [200, 400, 401].includes(result.status);
        return { ok: false, reason: invalid ? 'invalid' : 'network' };
      }
      halt();
      const previous = store.getMeta('lastUsername');
      if (previous !== null && previous !== username) store.resetAccount();
      await tokens.set(token);
      store.setMeta('username', username);
      store.setMeta('lastUsername', username);
      store.setMeta('paused', null);
      store.setMeta('authError', null);
      store.setMeta('lastError', null);
      emit();
      void flush();
      return { ok: true, username };
    },

    async disconnect(): Promise<void> {
      nextSyncAt = 0;
      halt();
      store.setMeta('username', null);
      store.setMeta('paused', null);
      store.setMeta('authError', null);
      store.setMeta('lastError', null);
      store.dropPending();
      emit();
      await tokens.delete();
    },

    setPaused(paused: boolean): void {
      halt();
      store.setMeta('paused', paused ? '1' : null);
      emit();
      if (!paused) void flush();
    },

    onListenCompleted(playLogId: string): void {
      if (store.getMeta('username') === null) return;
      store.queueListen(playLogId);
      emit();
      void flush();
    },

    onFavoriteChange(tracks: readonly TrackInfo[], score: 0 | 1): void {
      if (store.getMeta('username') === null) return;
      for (const track of tracks.filter(isSubmittable)) {
        store.putFeedback(track, score);
      }
      emit();
      void flush();
    },

    async refreshRecommendations(
      force: boolean,
    ): Promise<'updated' | 'skipped' | 'failed'> {
      if (!canSend()) return 'skipped';
      const fetchedAt = Number(store.getMeta('recommendationsFetchedAt'));
      const minAge = force
        ? FORCED_REFRESH_MIN_AGE_MS
        : RECOMMENDATION_MAX_AGE_MS;
      if (deps.now() - fetchedAt < minAge) {
        return 'skipped';
      }
      const signal = abort.signal;
      const token = await tokens.get();
      if (!token || signal.aborted) return 'skipped';
      try {
        const items = await fetchRecommendations(signal, token);
        // An empty answer is often an outage on their side: keep what we have.
        if (items.length > 0) store.replaceRecommendations(items);
        store.setMeta('recommendationsFetchedAt', String(deps.now()));
        return 'updated';
      } catch (error) {
        if (!(error instanceof StopFlush)) throw error;
        return signal.aborted ? 'skipped' : 'failed';
      } finally {
        emit();
      }
    },

    /** The user's favorited tracks. Reads only; nothing is changed. */
    async fetchFavorites(): Promise<FavoritesResult> {
      if (!canSend()) return { ok: false, reason: 'unavailable' };
      const signal = abort.signal;
      const token = await tokens.get();
      if (!token || signal.aborted) {
        return { ok: false, reason: 'unavailable' };
      }
      const user = encodeURIComponent(store.getMeta('username') ?? '');
      const favorites: RemoteFavorite[] = [];
      try {
        for (let page = 0; page < MAX_FEEDBACK_PAGES; page += 1) {
          const result = await call(
            signal,
            token,
            `/1/feedback/user/${user}/get-feedback?score=1&metadata=true&count=${FEEDBACK_PAGE}&offset=${page * FEEDBACK_PAGE}`,
          );
          if (result.status !== 200) return { ok: false, reason: 'failed' };
          const entries = field(result.body, 'feedback');
          if (!Array.isArray(entries)) return { ok: false, reason: 'failed' };
          for (const entry of entries) {
            const meta = field(entry, 'track_metadata');
            const created = Number(field(entry, 'created'));
            favorites.push({
              recordingMbid:
                text(field(entry, 'recording_mbid')) ??
                text(field(field(meta, 'mbid_mapping'), 'recording_mbid')),
              recordingMsid: text(field(entry, 'recording_msid')),
              artist: text(field(meta, 'artist_name')),
              title: text(field(meta, 'track_name')),
              createdAt: created > 0 ? created * 1000 : null,
            });
          }
          const total = Number(field(result.body, 'total_count')) || 0;
          if (entries.length === 0 || favorites.length >= total) break;
        }
      } catch (error) {
        if (!(error instanceof StopFlush)) throw error;
        return { ok: false, reason: 'failed' };
      } finally {
        emit();
      }
      return { ok: true, favorites };
    },

    noteImported(
      imported: readonly {
        track: TrackInfo;
        recordingMbid: string | null;
        recordingMsid: string | null;
      }[],
    ): void {
      if (store.getMeta('username') === null) return;
      for (const item of imported) {
        if (!isSubmittable(item.track)) continue;
        store.markImported(item.track, item.recordingMbid, item.recordingMsid);
      }
      emit();
    },

    isRemovalPending: (track: TrackInfo): boolean =>
      store.isRemovalPending(track),

    sentItems: () => ({
      listens: store.sentListens(200),
      favorites: store.sentFavorites(),
    }),

    /**
     * Queues whatever was never sent, then sends. The connect dialog covers
     * existing history and Favorites, so this asks nothing.
     */
    syncNow(favorites: readonly TrackInfo[]): Promise<void> {
      if (store.getMeta('username') === null || deps.now() < nextSyncAt) {
        return Promise.resolve();
      }
      nextSyncAt = deps.now() + SYNC_COOLDOWN_MS;
      store.queueHistory();
      for (const track of favorites.filter(isSubmittable)) {
        store.putFeedback(track, 1);
      }
      emit();
      return flush();
    },

    /** How long until a manual sync does anything again. */
    syncWaitMs: (): number => Math.max(0, nextSyncAt - deps.now()),

    favoritesToUpload(tracks: readonly TrackInfo[]): TrackInfo[] {
      return tracks.filter(
        track => isSubmittable(track) && !store.hasFavoriteQueued(track),
      );
    },

    clearListens(): void {
      halt();
      store.clearListens();
      emit();
      void flush();
    },

    /** True once: on reaching three favorites while never connected. */
    takeConnectOffer(favoriteCount: number): boolean {
      if (
        favoriteCount < OFFER_AT_FAVORITES ||
        store.getMeta('username') !== null ||
        store.getMeta('offerShown') === '1'
      ) {
        return false;
      }
      store.setMeta('offerShown', '1');
      return true;
    },
  };
}

export type ListenBrainzSyncEngine = ReturnType<typeof createListenBrainzSync>;
