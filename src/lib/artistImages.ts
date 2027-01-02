import { heroImageWidth } from '@/lib/artistImagePolicy';
import { USER_AGENT } from '@/lib/http';
import {
  type ImageCredit,
  creditFromCommons,
  parseCredit,
} from '@/lib/imageCredit';
import { musicBrainzQueue } from '@/lib/musicbrainzQueue';
import { busyDelay, sleepFor } from '@/lib/musicbrainzRetry';
import { getPreferences, subscribeToPreferences } from '@/lib/preferences';
import { STORAGE_KEYS, storage } from '@/lib/storage';
import type { Artist } from '@/types/artists';
import type { ArtistImageSource } from '@/types/preferences';
import { Directory, File, Paths } from 'expo-file-system';
import { PixelRatio } from 'react-native';

const WIKIDATA_API = 'https://www.wikidata.org/w/api.php';
const MUSICBRAINZ_API = 'https://musicbrainz.org/ws/2';
const COMMONS_FILE_PATH = 'https://commons.wikimedia.org/wiki/Special:FilePath';
const COMMONS_API = 'https://commons.wikimedia.org/w/api.php';
const DEFAULT_HEADERS = {
  'User-Agent': USER_AGENT,
  Accept: 'application/json',
};
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** Grace period before dropping artists that left the library. */
const PRUNE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
/** Refresh `lastSeenAt` at most daily to avoid a write per read. */
const LAST_SEEN_RESOLUTION_MS = 24 * 60 * 60 * 1000;
/** Raise when a lookup can find more, so earlier misses are searched again. */
const LOOKUP_VERSION = 2;
/** A few languages are enough, and each one is another request. */
const MAX_WIKIPEDIAS = 4;
/** Sitelinks that end like a Wikipedia but are not one. */
const NOT_WIKIPEDIA = new Set([
  'commonswiki',
  'mediawikiwiki',
  'metawiki',
  'specieswiki',
  'wikidatawiki',
]);
/** Ignore loose MusicBrainz name matches to avoid the wrong person. */
const MIN_MATCH_SCORE = 90;
const RETRY_DELAY_MS = 2_000;
/** Back off briefly after a DNS/network failure instead of retrying every artist. */
const OFFLINE_RETRY_MS = 30_000;
/** Wikimedia rate-limits bursts of image requests, so downloads are spaced out. */
const DOWNLOAD_INTERVAL_MS = 500;
/** A busy answer (429 or 503) pauses lookups, twice as long each time. */
const BUSY_PAUSE_MS = 30_000;
const MAX_BUSY_PAUSE_MS = 8 * 60_000;
/** Tries for one artist before leaving it for later. */
const BUSY_TRIES = 4;

let pausedUntil = 0;
let busyInARow = 0;

class ArtistImageRequestCancelled extends Error {
  constructor() {
    super('Artist image request cancelled');
    this.name = 'AbortError';
  }
}

export function isArtistImageCancellation(error: unknown): boolean {
  return (
    error instanceof ArtistImageRequestCancelled ||
    (error instanceof Error && error.name === 'AbortError')
  );
}

let networkAbort = new AbortController();
let watchedSource: ArtistImageSource | null = null;
let stopWatchingSource: (() => void) | null = null;

function currentSource(): ArtistImageSource {
  return getPreferences().artistImages;
}

/** Aborts in-flight lookups when artist images are turned off. */
function ensureSourceWatch() {
  if (stopWatchingSource) return;
  watchedSource = currentSource();
  stopWatchingSource = subscribeToPreferences(() => {
    const next = currentSource();
    if (next === watchedSource) return;
    watchedSource = next;
    networkAbort.abort();
    networkAbort = new AbortController();
  });
}

function networkSignal(): AbortSignal {
  ensureSourceWatch();
  if (currentSource() === 'off') throw new ArtistImageRequestCancelled();
  return networkAbort.signal;
}

function throwIfCancelled(signal: AbortSignal): void {
  if (signal.aborted) throw new ArtistImageRequestCancelled();
}

type ArtistImageSize = 'thumb' | 'hero';

/**
 * A resolved portrait. A `commons` entry picks the width at read time. A
 * `local` entry has both sizes downloaded once, so the artists tab and the
 * artist page never fetch the same picture twice. Both carry who made it.
 */
export type ArtistImage =
  | { kind: 'commons'; file: string; credit: ImageCredit }
  | { kind: 'local'; thumb: string; hero: string; credit: ImageCredit };

const ARTIST_IMAGE_DIRECTORY = 'artist-images';

const IMAGE_WIDTHS: Record<ArtistImageSize, number> = {
  thumb: 256,
  hero: heroImageWidth(PixelRatio.get()),
};

function errorText(error: unknown): string {
  if (error instanceof Error) {
    return `${error.message} ${error.cause ? String(error.cause) : ''}`;
  }
  return String(error);
}

export function isNetworkError(error: unknown): boolean {
  return /UnknownHostException|Unable to resolve host|No address associated with hostname|Network request failed|ERR_INTERNET_DISCONNECTED|ENOTFOUND|EAI_AGAIN/i.test(
    errorText(error),
  );
}

export function isFetchingPaused(): boolean {
  return Date.now() < pausedUntil;
}

export function fetchPauseRemaining(): number {
  return Math.max(0, pausedUntil - Date.now());
}

function isBusyError(error: unknown): boolean {
  return /status:? (429|503)|Too Many Requests/i.test(errorText(error));
}

/**
 * Starts a cooldown after a network error or a busy answer. Returns true when
 * the caller should stop fetching, so bursts fail once instead of per artist.
 */
export function noteFetchFailure(error: unknown): boolean {
  if (isBusyError(error)) {
    const pause = Math.min(BUSY_PAUSE_MS * 2 ** busyInARow, MAX_BUSY_PAUSE_MS);
    busyInARow += 1;
    pausedUntil = Date.now() + pause;
    return true;
  }
  if (!isNetworkError(error)) return false;
  pausedUntil = Date.now() + OFFLINE_RETRY_MS;
  return true;
}

export function artistImageUrl(
  image: ArtistImage,
  size: ArtistImageSize,
): string {
  if (image.kind === 'local') {
    return size === 'thumb' ? image.thumb : image.hero;
  }

  const width = IMAGE_WIDTHS[size];
  return `${COMMONS_FILE_PATH}/${encodeURIComponent(image.file)}?width=${width}`;
}

interface CacheEntry {
  image: ArtistImage | null;
  fetchedAt: number;
  lastSeenAt: number;
  lookup?: number;
}

type ArtistImageCache = Record<string, CacheEntry>;

type ArtistIdentity = Pick<Artist, 'id' | 'name' | 'musicBrainzId'>;

let cache: ArtistImageCache | null = null;
let loadPromise: Promise<ArtistImageCache> | null = null;

/** Undefined for a picture that has no credit, so cannot be shown. */
function parseImage(raw: unknown): ArtistImage | undefined {
  if (!raw || typeof raw !== 'object') return undefined;

  const { kind, file, thumb, hero, credit } = raw as Record<string, unknown>;
  const parsed = parseCredit(credit);
  if (!parsed) return undefined;
  if (kind === 'commons' && typeof file === 'string') {
    return { kind: 'commons', file, credit: parsed };
  }
  if (
    kind === 'local' &&
    typeof thumb === 'string' &&
    typeof hero === 'string'
  ) {
    return { kind: 'local', thumb, hero, credit: parsed };
  }
  return undefined;
}

/**
 * Keeps cached misses and credited pictures. `uncredited` lists the artists
 * whose saved picture came without a credit, as older versions stored them.
 */
function sanitize(value: unknown): {
  entries: ArtistImageCache;
  uncredited: string[];
} {
  const entries: ArtistImageCache = {};
  const uncredited: string[] = [];
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { entries, uncredited };
  }

  for (const [id, entry] of Object.entries(value)) {
    if (!entry || typeof entry !== 'object') continue;

    const record = entry as Partial<CacheEntry> & { url?: unknown };
    const { fetchedAt, lastSeenAt } = record;
    if (!Number.isFinite(fetchedAt)) continue;

    const raw = 'image' in record ? record.image : record.url;
    if (raw === null && record.lookup !== LOOKUP_VERSION) continue;

    const image = raw === null ? null : parseImage(raw);
    if (image === undefined) {
      uncredited.push(id);
      continue;
    }

    entries[id] = {
      image,
      lookup: record.lookup,
      fetchedAt: fetchedAt as number,
      lastSeenAt: Number.isFinite(lastSeenAt)
        ? (lastSeenAt as number)
        : (fetchedAt as number),
    };
  }
  return { entries, uncredited };
}

function loadCache(): Promise<ArtistImageCache> {
  if (cache) return Promise.resolve(cache);

  if (!loadPromise) {
    loadPromise = (async () => {
      try {
        const raw = await storage.getItem(STORAGE_KEYS.artistImages);
        const { entries, uncredited } = sanitize(raw ? JSON.parse(raw) : null);
        uncredited.forEach(deleteArtistImageFiles);
        cache = entries;
      } catch (error) {
        console.warn('[ArtistImages] Could not read cache', error);
        cache = {};
      }
      return cache;
    })();
  }

  return loadPromise;
}

async function persistCache(): Promise<void> {
  if (!cache) return;

  try {
    await storage.setItem(STORAGE_KEYS.artistImages, JSON.stringify(cache));
  } catch (error) {
    console.warn('[ArtistImages] Could not write cache', error);
  }
}

async function getJson(
  url: string,
  headers: Record<string, string> = {},
  attempt = 0,
  signal?: AbortSignal,
): Promise<unknown> {
  const activeSignal = signal ?? networkSignal();
  throwIfCancelled(activeSignal);

  if (url.startsWith(MUSICBRAINZ_API)) {
    await musicBrainzQueue();
    throwIfCancelled(activeSignal);
  }

  let response: Response;
  try {
    response = await fetch(url, {
      headers: { ...DEFAULT_HEADERS, ...headers },
      signal: activeSignal,
    });
  } catch (error) {
    if (activeSignal.aborted || isArtistImageCancellation(error)) {
      throw new ArtistImageRequestCancelled();
    }
    noteFetchFailure(error);
    throw error;
  }
  throwIfCancelled(activeSignal);
  if (response.ok) return response.json();

  // MusicBrainz throttles bursts with 403, 429, and 503, and stays busy long
  // enough to need several tries. Other services get one.
  const retryable =
    response.status === 403 ||
    response.status === 429 ||
    response.status === 503;
  const delay = url.startsWith(MUSICBRAINZ_API)
    ? busyDelay(response, attempt)
    : attempt === 0
      ? RETRY_DELAY_MS
      : null;
  if (retryable && delay !== null) {
    await sleepFor(delay);
    throwIfCancelled(activeSignal);
    return getJson(url, headers, attempt + 1, activeSignal);
  }

  throw new Error(`Request failed with status ${response.status}`);
}

/** Covers files whose tags carry no musicbrainz_artistid. */
async function findMusicBrainzId(
  name: string,
  signal: AbortSignal,
): Promise<string | null> {
  const query = new URLSearchParams({
    query: `artist:"${name.replaceAll('"', '')}"`,
    fmt: 'json',
    limit: '1',
  });
  const data = (await getJson(
    `${MUSICBRAINZ_API}/artist?${query}`,
    {},
    0,
    signal,
  )) as {
    artists?: { id?: unknown; score?: unknown }[];
  };

  const best = data.artists?.[0];
  if (!best || typeof best.id !== 'string') return null;

  const score = typeof best.score === 'number' ? best.score : 0;
  return score >= MIN_MATCH_SCORE ? best.id : null;
}

async function findWikidataId(
  musicBrainzId: string,
  signal: AbortSignal,
): Promise<string | null> {
  const query = new URLSearchParams({
    action: 'query',
    list: 'search',
    srsearch: `haswbstatement:P434=${musicBrainzId}`,
    format: 'json',
  });
  const data = (await getJson(`${WIKIDATA_API}?${query}`, {}, 0, signal)) as {
    query?: { search?: { title?: unknown }[] };
  };

  const title = data.query?.search?.[0]?.title;
  return typeof title === 'string' ? title : null;
}

/** For artists whose MusicBrainz id Wikidata has not recorded. */
async function findMusicBrainzLinks(
  musicBrainzId: string,
  signal: AbortSignal,
): Promise<{ wikidataId: string | null; file: string | null }> {
  const data = (await getJson(
    `${MUSICBRAINZ_API}/artist/${encodeURIComponent(musicBrainzId)}?inc=url-rels&fmt=json`,
    {},
    0,
    signal,
  )) as { relations?: { type?: unknown; url?: { resource?: unknown } }[] };

  const linked = (type: string, prefix: string): string | null => {
    for (const relation of data.relations ?? []) {
      const resource = relation.url?.resource;
      if (relation.type !== type || typeof resource !== 'string') continue;
      if (resource.startsWith(prefix)) return resource.slice(prefix.length);
    }
    return null;
  };

  const file = linked('image', 'https://commons.wikimedia.org/wiki/File:');
  return {
    wikidataId: linked('wikidata', 'https://www.wikidata.org/wiki/'),
    file: file ? decodeURIComponent(file) : null,
  };
}

async function findImageFile(
  wikidataId: string,
  signal: AbortSignal,
): Promise<string | null> {
  const query = new URLSearchParams({
    action: 'wbgetclaims',
    entity: wikidataId,
    property: 'P18',
    format: 'json',
  });
  const data = (await getJson(`${WIKIDATA_API}?${query}`, {}, 0, signal)) as {
    claims?: {
      P18?: {
        rank?: unknown;
        mainsnak?: { datavalue?: { value?: unknown } };
      }[];
    };
  };

  const claims = data.claims?.P18?.filter(claim => claim.rank !== 'deprecated');
  const best = claims?.find(claim => claim.rank === 'preferred') ?? claims?.[0];
  const value = best?.mainsnak?.datavalue?.value;
  return typeof value === 'string' ? value : null;
}

/** Lead images are sometimes a logo or an autograph instead of the artist. */
function isPhoto(file: string): boolean {
  return (
    /\.jpe?g$/i.test(file) && !/logo|autograph|signature|_sig\b/i.test(file)
  );
}

/** The free lead image of the artist's articles, English first. */
async function findWikipediaImage(
  wikidataId: string,
  signal: AbortSignal,
): Promise<string | null> {
  const query = new URLSearchParams({
    action: 'wbgetentities',
    ids: wikidataId,
    props: 'sitelinks',
    format: 'json',
  });
  const data = (await getJson(`${WIKIDATA_API}?${query}`, {}, 0, signal)) as {
    entities?: Record<
      string,
      { sitelinks?: Record<string, { title?: unknown }> }
    >;
  };

  const wikis = Object.entries(data.entities?.[wikidataId]?.sitelinks ?? {})
    .filter(([site]) => site.endsWith('wiki') && !NOT_WIKIPEDIA.has(site))
    .sort(([a], [b]) => Number(b === 'enwiki') - Number(a === 'enwiki'))
    .slice(0, MAX_WIKIPEDIAS);

  for (const [site, { title }] of wikis) {
    if (typeof title !== 'string') continue;

    const language = site.slice(0, -'wiki'.length).replaceAll('_', '-');
    const page = new URLSearchParams({
      action: 'query',
      titles: title,
      prop: 'pageimages',
      piprop: 'name',
      pilicense: 'free',
      format: 'json',
      formatversion: '2',
    });
    const found = (await getJson(
      `https://${language}.wikipedia.org/w/api.php?${page}`,
      {},
      0,
      signal,
    )) as { query?: { pages?: { pageimage?: unknown }[] } };

    const file = found.query?.pages?.[0]?.pageimage;
    if (typeof file === 'string' && isPhoto(file)) return file;
  }
  return null;
}

function stripFilePrefix(fileName: string): string {
  return fileName.startsWith('File:') ? fileName.slice(5) : fileName;
}

async function findImageCredit(
  file: string,
  signal: AbortSignal,
): Promise<ImageCredit | null> {
  const query = new URLSearchParams({
    action: 'query',
    titles: `File:${file}`,
    prop: 'imageinfo',
    iiprop: 'url|extmetadata',
    iiextmetadatafilter: 'Artist|Attribution|LicenseShortName',
    format: 'json',
    formatversion: '2',
  });
  return creditFromCommons(
    await getJson(`${COMMONS_API}?${query}`, {}, 0, signal),
  );
}

/** Null when there is no portrait, or none that can be credited. */
async function findWikimediaImage(
  artist: ArtistIdentity,
  signal: AbortSignal,
): Promise<ArtistImage | null> {
  throwIfCancelled(signal);
  const musicBrainzId =
    artist.musicBrainzId ?? (await findMusicBrainzId(artist.name, signal));
  throwIfCancelled(signal);
  if (!musicBrainzId) return null;
  let wikidataId = await findWikidataId(musicBrainzId, signal);
  let linkedFile: string | null = null;
  if (!wikidataId) {
    const links = await findMusicBrainzLinks(musicBrainzId, signal);
    wikidataId = links.wikidataId;
    linkedFile = links.file;
  }
  throwIfCancelled(signal);
  const found =
    (wikidataId
      ? ((await findImageFile(wikidataId, signal)) ??
        (await findWikipediaImage(wikidataId, signal)))
      : null) ?? linkedFile;
  if (!found) return null;

  const file = stripFilePrefix(found);
  const credit = await findImageCredit(file, signal);
  return credit ? { kind: 'commons', file, credit } : null;
}

/** Cached entries newer than the TTL, including cached misses. */
export async function readCachedArtistImages(
  artists: readonly ArtistIdentity[],
): Promise<Map<string, ArtistImage | null>> {
  const index = await loadCache();
  const now = Date.now();

  const result = new Map<string, ArtistImage | null>();
  let mutated = false;

  for (const artist of artists) {
    const entry = index[artist.id];
    if (!entry) continue;

    if (now - entry.lastSeenAt > LAST_SEEN_RESOLUTION_MS) {
      entry.lastSeenAt = now;
      mutated = true;
    }
    if (now - entry.fetchedAt < CACHE_TTL_MS) {
      // Remote entries render from expo-image's disk cache. Downloading them
      // here pre-warmed the whole library on every reload and hit the rate limit.
      result.set(artist.id, entry.image);
    }
  }

  const cutoff = now - PRUNE_AFTER_MS;
  const present = new Set(artists.map(artist => artist.id));
  for (const id of Object.keys(index)) {
    if (present.has(id) || index[id].lastSeenAt > cutoff) continue;
    deleteArtistImageFiles(id);
    delete index[id];
    mutated = true;
  }

  if (mutated) void persistCache();

  return result;
}

/**
 * Already-downloaded portraits only. Safe to show while networking is off:
 * remote cached URLs are skipped because rendering them could make a request.
 */
export async function readOfflineCachedArtistImages(
  artists: readonly ArtistIdentity[],
): Promise<Map<string, ArtistImage | null>> {
  const index = await loadCache();
  const result = new Map<string, ArtistImage | null>();
  for (const artist of artists) {
    const image = index[artist.id]?.image;
    if (image?.kind === 'local') result.set(artist.id, image);
  }
  return result;
}

function artistImageDirectory(): Directory {
  const directory = new Directory(Paths.document, ARTIST_IMAGE_DIRECTORY);
  if (!directory.exists) {
    directory.create({ intermediates: true, idempotent: true });
  }
  return directory;
}

/** Best effort. A leftover file is harmless. A crash during prune is not. */
function deleteArtistImageFiles(artistId: string) {
  try {
    const directory = artistImageDirectory();
    for (const name of [`${artistId}-hero.jpg`, `${artistId}-thumb.jpg`]) {
      const file = new File(directory, name);
      if (file.exists) file.delete();
    }
  } catch {
    // Ignore. Maintenance will not retry and the cache entry is already gone.
  }
}

/** Artist ids whose download is already running, so reads do not duplicate it. */
const materializing = new Set<string>();

/** Lookups already running, keyed by artist. */
const lookups = new Map<string, Promise<ArtistImage | null>>();

let nextDownloadAt = 0;

async function waitForDownloadSlot(signal: AbortSignal): Promise<void> {
  throwIfCancelled(signal);
  const wait = nextDownloadAt - Date.now();
  if (wait > 0) {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        signal.removeEventListener('abort', onAbort);
        resolve();
      }, wait);
      const onAbort = () => {
        clearTimeout(timer);
        reject(new ArtistImageRequestCancelled());
      };
      signal.addEventListener('abort', onAbort, { once: true });
    });
  }
  throwIfCancelled(signal);
  nextDownloadAt = Date.now() + DOWNLOAD_INTERVAL_MS;
}

/**
 * Downloads the fresh image and only then replaces the previous file. The
 * `.part` name keeps a truncated write from being served, and replacing the
 * target prevents an old cover from sticking after the source changes.
 */
async function downloadTo(
  directory: Directory,
  name: string,
  url: string,
  signal: AbortSignal,
): Promise<File> {
  throwIfCancelled(signal);
  const target = new File(directory, name);
  await waitForDownloadSlot(signal);
  throwIfCancelled(signal);
  const partial = new File(directory, `${name}.part`);
  if (partial.exists) partial.delete();
  try {
    // Wikimedia rejects requests without a descriptive User-Agent (403).
    await File.downloadFileAsync(url, partial, {
      headers: { 'User-Agent': USER_AGENT },
    });
    throwIfCancelled(signal);
  } catch (error) {
    if (partial.exists) {
      try {
        partial.delete();
      } catch {
        // A leftover partial file is harmless.
      }
    }
    if (signal.aborted || isArtistImageCancellation(error)) {
      throw new ArtistImageRequestCancelled();
    }
    throw error;
  }
  if (target.exists) target.delete();
  partial.move(target);
  return target;
}

/**
 * Downloads both sizes once. Returns a `local` image on success, or the original
 * remote source if anything fails.
 */
async function materializeArtistImage(
  artistId: string,
  image: ArtistImage,
  signal: AbortSignal,
): Promise<ArtistImage> {
  throwIfCancelled(signal);
  if (
    image.kind === 'local' ||
    materializing.has(artistId) ||
    isFetchingPaused()
  ) {
    return image;
  }

  materializing.add(artistId);
  try {
    const directory = artistImageDirectory();
    // Both sizes come from the server; decoding a full-size hero on device is
    // what exhausted the heap.
    const heroFile = await downloadTo(
      directory,
      `${artistId}-hero.jpg`,
      artistImageUrl(image, 'hero'),
      signal,
    );
    const thumbFile = await downloadTo(
      directory,
      `${artistId}-thumb.jpg`,
      artistImageUrl(image, 'thumb'),
      signal,
    );

    return {
      kind: 'local',
      thumb: thumbFile.uri,
      hero: heroFile.uri,
      credit: image.credit,
    };
  } catch (error) {
    if (signal.aborted || isArtistImageCancellation(error)) {
      throw new ArtistImageRequestCancelled();
    }
    if (!noteFetchFailure(error)) {
      console.warn('[ArtistImages] Could not cache image locally', { error });
    }
    return image;
  } finally {
    materializing.delete(artistId);
  }
}

export function fetchArtistImage(
  artist: ArtistIdentity,
): Promise<ArtistImage | null> {
  const running = lookups.get(artist.id);
  if (running) return running;

  let signal: AbortSignal;
  try {
    signal = networkSignal();
  } catch (error) {
    return Promise.reject(error);
  }

  // Concurrent readers share one request, so a 503 is reported once.
  const lookup = lookupArtistImage(artist, signal).finally(() => {
    lookups.delete(artist.id);
  });
  lookups.set(artist.id, lookup);
  return lookup;
}

/** Waits out any pause, and tries again while the services are busy. */
export async function fetchArtistImageWhenFree(
  artist: ArtistIdentity,
  isCancelled: () => boolean,
): Promise<ArtistImage | null> {
  for (let attempt = 1; ; attempt += 1) {
    await sleepFor(fetchPauseRemaining());
    if (isCancelled()) throw new ArtistImageRequestCancelled();
    try {
      const image = await fetchArtistImage(artist);
      busyInARow = 0;
      return image;
    } catch (error) {
      if (!isBusyError(error) || attempt === BUSY_TRIES) throw error;
      noteFetchFailure(error);
    }
  }
}

async function lookupArtistImage(
  artist: ArtistIdentity,
  signal: AbortSignal,
): Promise<ArtistImage | null> {
  throwIfCancelled(signal);
  const index = await loadCache();
  throwIfCancelled(signal);

  const image = await findWikimediaImage(artist, signal);
  throwIfCancelled(signal);

  const cached = image
    ? await materializeArtistImage(artist.id, image, signal)
    : null;
  throwIfCancelled(signal);
  // No artwork means no stale downloaded cover may remain for this artist.
  if (!cached) deleteArtistImageFiles(artist.id);

  const now = Date.now();
  index[artist.id] = {
    image: cached,
    lookup: LOOKUP_VERSION,
    fetchedAt: now,
    lastSeenAt: now,
  };
  void persistCache();
  return cached;
}
