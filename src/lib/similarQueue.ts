import { normalizeGenreText } from './genres';
import {
  type GenreStats,
  MIN_SIMILARITY,
  type SimilaritySong,
  computeSimilarity,
  pickWeighted,
  resolveSeedGenres,
  scoreWeight,
} from './similarity';

export const SIMILAR_BATCH_SIZE = 10;
export const SIMILAR_LOW_WATER = 3;
export const RECENT_EXCLUSION_LIMIT = 25;
export const ARTIST_WINDOW_SIZE = 10;
export const ARTIST_MAX_IN_WINDOW = 2;
export const RARE_EVERY = 5;
export const TOP_CANDIDATES = 16;

export type SimilarQueuePick = {
  songId: string;
  rare: boolean;
  similarity: number;
  score: number;
};

type HistoryEntry = { artistIds: readonly string[] };
type ScoredSong = {
  song: SimilaritySong;
  similarity: number;
  score: number;
};

function sharesArtist(a: readonly string[], b: readonly string[]): boolean {
  return a.some(artistId => b.includes(artistId));
}

function artistAllowed(
  song: SimilaritySong,
  history: readonly HistoryEntry[],
): { backToBackOk: boolean; capOk: boolean } {
  if (song.artistIds.length === 0) {
    return { backToBackOk: true, capOk: true };
  }
  const last = history[history.length - 1];
  const backToBackOk = !last || !sharesArtist(song.artistIds, last.artistIds);

  const window = history.slice(-(ARTIST_WINDOW_SIZE - 1));
  const counts = new Map<string, number>();
  for (const entry of window) {
    for (const artistId of entry.artistIds) {
      counts.set(artistId, (counts.get(artistId) ?? 0) + 1);
    }
  }
  const capOk = song.artistIds.every(
    artistId => (counts.get(artistId) ?? 0) < ARTIST_MAX_IN_WINDOW,
  );
  return { backToBackOk, capOk };
}

function buildGenreStats(songs: readonly SimilaritySong[]): GenreStats {
  const counts = new Map<string, number>();
  let total = 0;
  for (const song of songs) {
    total += 1;
    const unique = new Set(
      song.genres
        .map(normalizeGenreText)
        .filter((genre): genre is string => Boolean(genre)),
    );
    for (const genre of unique) {
      counts.set(genre, (counts.get(genre) ?? 0) + 1);
    }
  }
  return { counts, total };
}

/**
 * Builds one batch of similar songs. Only songs linked by genre or artist can
 * qualify, and every pick must meet MIN_SIMILARITY. If too few qualify, the
 * recent-play window relaxes first, then the artist limits; after that the
 * queue is shorter rather than including unrelated songs.
 */
export function generateSimilarBatch(input: {
  seed: SimilaritySong;
  songs: readonly SimilaritySong[];
  recentIds: readonly string[];
  lockedExcludeIds: readonly string[];
  artistHistory: readonly HistoryEntry[];
  count: number;
  startSlot?: number;
  rng?: () => number;
}): SimilarQueuePick[] {
  const rng = input.rng ?? Math.random;
  const locked = new Set<string>([input.seed.id, ...input.lockedExcludeIds]);
  const recent = [
    ...new Set(input.recentIds.filter(id => !locked.has(id))),
  ].slice(0, RECENT_EXCLUSION_LIMIT);

  const effectiveSeed = resolveSeedGenres(input.seed, input.songs);
  const genreStats = buildGenreStats(input.songs);
  const qualified: ScoredSong[] = [];
  for (const song of input.songs) {
    if (locked.has(song.id)) continue;
    const result = computeSimilarity(effectiveSeed, song, genreStats);
    if (!result.qualified || result.similarity < MIN_SIMILARITY) continue;
    qualified.push({
      song,
      similarity: result.similarity,
      score: result.score,
    });
  }
  if (qualified.length === 0) return [];

  let remaining = qualified;
  const history: HistoryEntry[] = input.artistHistory
    .slice(-(ARTIST_WINDOW_SIZE - 1))
    .map(entry => ({ artistIds: [...entry.artistIds] }));
  const picks: SimilarQueuePick[] = [];
  const startSlot = input.startSlot ?? 0;
  let recentCutoff = recent.length;

  const pickFrom = (
    eligible: readonly ScoredSong[],
    rare: boolean,
  ): ScoredSong | null => {
    if (eligible.length === 0) return null;
    if (rare) {
      const zeroPlay = eligible.filter(
        candidate => candidate.song.playCount === 0,
      );
      const pool =
        zeroPlay.length > 0
          ? zeroPlay
          : eligible.filter(
              candidate =>
                candidate.song.playCount ===
                Math.min(...eligible.map(item => item.song.playCount)),
            );
      if (pool.length > 0) {
        return pickWeighted(
          pool,
          pool.map(candidate => scoreWeight(candidate.score)),
          rng,
        );
      }
    }
    const top = [...eligible]
      .sort((a, b) => b.score - a.score)
      .slice(0, TOP_CANDIDATES);
    return pickWeighted(
      top,
      top.map(candidate => scoreWeight(candidate.score)),
      rng,
    );
  };

  const eligibleWith = (
    mode: 'strict' | 'relaxBackToBack' | 'relaxAll',
    cutoff: number,
  ): ScoredSong[] => {
    const recentSet = new Set(recent.slice(0, cutoff));
    return remaining.filter(candidate => {
      if (recentSet.has(candidate.song.id)) return false;
      if (mode === 'relaxAll') return true;
      const allowed = artistAllowed(candidate.song, history);
      if (mode === 'relaxBackToBack') return allowed.capOk;
      return allowed.backToBackOk && allowed.capOk;
    });
  };

  for (let index = 0; index < input.count; index += 1) {
    if (remaining.length === 0) break;
    const rareSlot = (startSlot + index + 1) % RARE_EVERY === 0;
    let chosen: ScoredSong | null = null;

    // 1. Relax the recent-play window first, keeping artist rules strict.
    for (let cutoff = recentCutoff; cutoff >= 0; cutoff -= 1) {
      const candidate = pickFrom(eligibleWith('strict', cutoff), rareSlot);
      if (candidate) {
        chosen = candidate;
        recentCutoff = cutoff;
        break;
      }
    }
    // 2. Only then relax artist limits, with the recent window fully open.
    if (!chosen) {
      chosen = pickFrom(eligibleWith('relaxBackToBack', 0), rareSlot);
      if (chosen) recentCutoff = 0;
    }
    if (!chosen) {
      chosen = pickFrom(eligibleWith('relaxAll', 0), rareSlot);
      if (chosen) recentCutoff = 0;
    }
    // 3. No unrelated substitute: return a shorter queue.
    if (!chosen) break;

    picks.push({
      songId: chosen.song.id,
      rare: rareSlot,
      similarity: chosen.similarity,
      score: chosen.score,
    });
    history.push({ artistIds: chosen.song.artistIds });
    remaining = remaining.filter(item => item.song.id !== chosen.song.id);
  }

  return picks;
}
