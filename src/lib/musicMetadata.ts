import type { ReleaseType } from '@/types/releases';

/**
 * Identity key for artist names. Case, compatibility forms and surrounding or
 * repeated whitespace are ignored so "Groza" and "GROZA" are one artist.
 */
export function artistMatchKey(name: string): string {
  return name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function titleFromFilename(filename: string): string {
  return filename.replace(/\.[^.]+$/, '');
}

export function tagValues(value: string | string[] | undefined): string[] {
  const values = Array.isArray(value) ? value : value ? [value] : [];
  return [...new Set(values.map(value => value.trim()).filter(Boolean))];
}

export function firstTagValue(
  value: string | string[] | undefined,
): string | null {
  return tagValues(value)[0] ?? null;
}

export function releaseTypeFromTags(
  releaseTypes: readonly string[],
): ReleaseType {
  const joined = releaseTypes.join(' ').toLowerCase();
  if (joined.includes('single')) return 'single';
  if (joined.includes('ep')) return 'ep';
  if (joined.includes('album')) return 'album';
  return 'unknown';
}

/** Mirrors the release identity used by the native tag reader's artwork cache. */
export function artworkReleaseKey(input: {
  albumId: string | null;
  title: string;
  type: ReleaseType;
}): string {
  if (input.albumId) return `mb:${input.albumId}`;
  return `title:${input.title}\u0000${input.type}`;
}
