import type { FetchLike } from '@/lib/listenbrainz/api';
import type { RequestQueue } from '@/lib/musicbrainzQueue';

/** MusicBrainz uses ISO 639-3. */
const CODES: Record<string, string> = {
  eng: 'en',
  rus: 'ru',
  ukr: 'uk',
  spa: 'es',
  fra: 'fr',
  deu: 'de',
  ita: 'it',
  por: 'pt',
  pol: 'pl',
  jpn: 'ja',
  zho: 'zh',
  kor: 'ko',
  bul: 'bg',
  ell: 'el',
  heb: 'he',
  ara: 'ar',
  nld: 'nl',
  swe: 'sv',
  fin: 'fi',
  tur: 'tr',
};

const TIMEOUT_MS = 15_000;

type Recording = {
  relations?: { type: string; work?: { languages?: string[] } }[];
};

/** The language a recording's work is sung in, or null when it isn't one. */
export function createWorkLanguageFinder(deps: {
  fetch: FetchLike;
  userAgent: string;
  queue: RequestQueue;
}) {
  return async (recordingId: string): Promise<string | null> => {
    await deps.queue();
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
    const response = await deps
      .fetch(
        `https://musicbrainz.org/ws/2/recording/${encodeURIComponent(recordingId)}?inc=work-rels&fmt=json`,
        { headers: { 'User-Agent': deps.userAgent }, signal: abort.signal },
      )
      .finally(() => clearTimeout(timer));
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`MusicBrainz ${response.status}`);
    const body = (await response.json()) as Recording;
    const languages = new Set(
      body.relations?.flatMap(relation =>
        relation.type === 'performance' ? (relation.work?.languages ?? []) : [],
      ),
    );
    const [only] = languages;
    return languages.size === 1 ? (CODES[only] ?? null) : null;
  };
}
