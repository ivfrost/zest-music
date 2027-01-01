import {
  canonicalGenre,
  comparableGenres,
  genreFamilies,
  genreParents,
  isBroadGenre,
  isWeakGenre,
} from './genres';

export type SimilaritySong = {
  id: string;
  title: string;
  uri: string;
  identityKey: string;
  artistIds: readonly string[];
  releaseId: string;
  recordingMbid: string | null;
  genres: readonly string[];
  releaseYear: number | null;
  releaseType: string | null;
  favorite: boolean;
  playCount: number;
  skipCount: number;
  offeredCount: number;
  /** Recommended by ListenBrainz, read from the local cache. */
  recommended?: boolean;
};

export type GenreStats = {
  counts: ReadonlyMap<string, number>;
  total: number;
};

export type SimilarityBreakdown = {
  exactGenres: number;
  subfamilyGenres: number;
  parentGenres: number;
  artist: number;
  release: number;
  recording: number;
  year: number;
  releaseType: number;
  favoriteBonus: number;
  playBonus: number;
  skipPenalty: number;
  offerPenalty: number;
  recommendedBonus: number;
};

export type SimilarityResult = {
  qualified: boolean;
  similarity: number;
  score: number;
  breakdown: SimilarityBreakdown;
};

/** Tunable weights. Bonuses are capped so favorites do not dominate. */
export const EXACT_GENRE_WEIGHT = 5;
export const SUBFAMILY_GENRE_WEIGHT = 1.25;
export const PARENT_GENRE_WEIGHT = 0.2;
export const SHARED_ARTIST_WEIGHT = 1.5;
export const SAME_RELEASE_WEIGHT = 1.5;
export const SAME_RECORDING_WEIGHT = 4;
export const SAME_YEAR_WEIGHT = 0.4;
export const SAME_RELEASE_TYPE_WEIGHT = 0.3;

export const FAVORITE_BONUS = 1.25;
export const PLAY_BONUS_WEIGHT = 0.35;
export const PLAY_BONUS_CAP = 1.25;
export const BEHAVIOR_BONUS_CAP = 2;
export const SKIP_PENALTY_WEIGHT = 0.4;
export const SKIP_PENALTY_CAP = 1.6;
export const OFFER_DECAY_WEIGHT = 0.75;
export const OFFER_DECAY_CAP = 2.25;
/** Small on purpose, and ranking only: it never makes a song qualify. */
export const RECOMMENDED_BONUS = 0.75;

/** Every pick must clear this similarity, not only the rare slot. */
export const MIN_SIMILARITY = 0.5;
export const RARE_MIN_SIMILARITY = MIN_SIMILARITY;

const EMPTY_BREAKDOWN: SimilarityBreakdown = {
  exactGenres: 0,
  subfamilyGenres: 0,
  parentGenres: 0,
  artist: 0,
  release: 0,
  recording: 0,
  year: 0,
  releaseType: 0,
  favoriteBonus: 0,
  playBonus: 0,
  skipPenalty: 0,
  offerPenalty: 0,
  recommendedBonus: 0,
};

function sharesArtist(a: readonly string[], b: readonly string[]): boolean {
  return a.some(artistId => b.includes(artistId));
}

export function rarityFactor(genre: string, stats?: GenreStats): number {
  if (!stats || stats.total <= 0) return 1;
  const frequency = stats.counts.get(canonicalGenre(genre)) ?? 0;
  const idf = Math.log((stats.total + 1) / (frequency + 1));
  const max = Math.log(stats.total + 1);
  if (max <= 0) return 1;
  // Common genres ~0.5, genres rare in this library up to ~1.5.
  return Math.min(1.5, Math.max(0.5, 0.5 + idf / max));
}

function hasSpecificGenreForParent(
  genres: readonly string[],
  parent: string,
): boolean {
  return genres.some(
    genre => !isBroadGenre(genre) && genreParents(genre).includes(parent),
  );
}

/**
 * Finds songs that share an artist or genre with the seed and resolves genre
 * from the same artist's other songs when the seed has no genre tag.
 */
export function resolveSeedGenres(
  seed: SimilaritySong,
  songs: readonly SimilaritySong[],
): SimilaritySong {
  if (comparableGenres(seed.genres).length > 0) return seed;
  const fallback = new Set<string>();
  for (const song of songs) {
    if (song.id === seed.id) continue;
    if (!sharesArtist(song.artistIds, seed.artistIds)) continue;
    for (const genre of song.genres) fallback.add(genre);
  }
  return fallback.size > 0 ? { ...seed, genres: [...fallback] } : seed;
}

export function computeSimilarity(
  seed: SimilaritySong,
  candidate: SimilaritySong,
  genreStats?: GenreStats,
): SimilarityResult {
  const seedAll = comparableGenres(seed.genres);
  const candidateAll = comparableGenres(candidate.genres);
  // Weak labels score when shared, but only these can link two songs.
  const seedGenres = seedAll.filter(genre => !isWeakGenre(genre));
  const candidateGenres = candidateAll.filter(genre => !isWeakGenre(genre));

  const exactRatings = new Map<string, number>();
  for (const genre of seedAll) {
    if (!candidateAll.includes(genre)) continue;
    // A broad tag such as "rock" says nothing when both songs say more.
    const parent = isBroadGenre(genre) ? genreParents(genre)[0] : undefined;
    if (
      parent &&
      hasSpecificGenreForParent(seedGenres, parent) &&
      hasSpecificGenreForParent(candidateGenres, parent)
    )
      continue;
    exactRatings.set(genre, rarityFactor(genre, genreStats));
  }

  const subfamilyRatings = new Map<string, number>();
  const parentRatings = new Map<string, number>();
  for (const seedGenre of seedGenres) {
    for (const candidateGenre of candidateGenres) {
      if (seedGenre === candidateGenre) continue;
      const rarity =
        (rarityFactor(seedGenre, genreStats) +
          rarityFactor(candidateGenre, genreStats)) /
        2;
      const best = (ratings: Map<string, number>, name: string) =>
        ratings.set(name, Math.max(ratings.get(name) ?? 0, rarity));
      const candidateFamilies = genreFamilies(candidateGenre);
      for (const family of genreFamilies(seedGenre)) {
        if (candidateFamilies.includes(family)) best(subfamilyRatings, family);
      }
      const otherParents = genreParents(candidateGenre);
      for (const parent of genreParents(seedGenre)) {
        if (otherParents.includes(parent)) best(parentRatings, parent);
      }
    }
  }
  const artistLinked = sharesArtist(seed.artistIds, candidate.artistIds);
  const exactLinked = [...exactRatings.keys()].some(
    genre => !isWeakGenre(genre),
  );
  const subfamilyLinked = subfamilyRatings.size > 0;
  let parentLinked = false;
  if (!exactLinked && !subfamilyLinked && parentRatings.size > 0) {
    parentLinked = [...parentRatings.keys()].some(
      parent =>
        !hasSpecificGenreForParent(seedGenres, parent) &&
        !hasSpecificGenreForParent(candidateGenres, parent),
    );
  }
  const qualified =
    artistLinked || exactLinked || subfamilyLinked || parentLinked;
  if (!qualified) {
    return {
      qualified: false,
      similarity: 0,
      score: 0,
      breakdown: { ...EMPTY_BREAKDOWN },
    };
  }

  const exactGenres =
    [...exactRatings.values()].reduce((sum, rarity) => sum + rarity, 0) *
    EXACT_GENRE_WEIGHT;
  const subfamilyGenres =
    [...subfamilyRatings.values()].reduce((sum, rarity) => sum + rarity, 0) *
    SUBFAMILY_GENRE_WEIGHT;
  const parentGenres =
    exactLinked || subfamilyLinked
      ? 0
      : [...parentRatings.values()].reduce((sum, rarity) => sum + rarity, 0) *
        PARENT_GENRE_WEIGHT;
  const artist = artistLinked ? SHARED_ARTIST_WEIGHT : 0;
  const recording =
    seed.recordingMbid && seed.recordingMbid === candidate.recordingMbid
      ? SAME_RECORDING_WEIGHT
      : 0;
  const release =
    seed.releaseId && seed.releaseId === candidate.releaseId
      ? SAME_RELEASE_WEIGHT
      : 0;
  const year =
    seed.releaseYear != null &&
    candidate.releaseYear != null &&
    Math.abs(seed.releaseYear - candidate.releaseYear) <= 1
      ? SAME_YEAR_WEIGHT
      : 0;
  const releaseType =
    seed.releaseType && seed.releaseType === candidate.releaseType
      ? SAME_RELEASE_TYPE_WEIGHT
      : 0;

  const favoriteBonus = candidate.favorite ? FAVORITE_BONUS : 0;
  const playBonus = Math.min(
    Math.log1p(Math.max(0, candidate.playCount)) * PLAY_BONUS_WEIGHT,
    PLAY_BONUS_CAP,
  );
  const behavior = Math.min(favoriteBonus + playBonus, BEHAVIOR_BONUS_CAP);
  const skipPenalty = Math.min(
    Math.max(0, candidate.skipCount) * SKIP_PENALTY_WEIGHT,
    SKIP_PENALTY_CAP,
  );
  const offerPenalty = Math.min(
    Math.max(0, candidate.offeredCount) * OFFER_DECAY_WEIGHT,
    OFFER_DECAY_CAP,
  );

  const recommendedBonus = candidate.recommended ? RECOMMENDED_BONUS : 0;

  const similarity =
    exactGenres +
    subfamilyGenres +
    parentGenres +
    artist +
    recording +
    release +
    year +
    releaseType;

  return {
    qualified: true,
    similarity,
    score:
      similarity + behavior + recommendedBonus - skipPenalty - offerPenalty,
    breakdown: {
      exactGenres,
      subfamilyGenres,
      parentGenres,
      artist,
      release,
      recording,
      year,
      releaseType,
      favoriteBonus,
      playBonus,
      skipPenalty,
      offerPenalty,
      recommendedBonus,
    },
  };
}

/** Weighted random pick using a caller-supplied random function for determinism. */
export function pickWeighted<T>(
  items: readonly T[],
  weights: readonly number[],
  rng: () => number,
): T | null {
  if (items.length === 0) return null;
  const safeWeights = items.map((_, index) =>
    Math.max(0.0001, weights[index] ?? 0.0001),
  );
  const total = safeWeights.reduce((sum, weight) => sum + weight, 0);
  let target = Math.min(Math.max(rng(), 0), 0.999999999) * total;
  for (let index = 0; index < items.length; index += 1) {
    target -= safeWeights[index];
    if (target < 0) return items[index];
  }
  return items[items.length - 1];
}

export function scoreWeight(score: number): number {
  return Math.max(0.05, score + 1);
}
