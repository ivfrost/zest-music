export const PLAYLIST_TITLE_MAX_LENGTH = 80;

function normalizedTitle(title: string) {
  return title.trim().toLocaleLowerCase();
}

/** First free `<title> copy`, `<title> copy 2`, ... for a duplicated playlist. */
export function uniqueCopyTitle(
  existingTitles: readonly string[],
  sourceTitle: string,
): string {
  const taken = new Set(existingTitles.map(normalizedTitle));
  const base = sourceTitle.trim() || 'Playlist';
  for (let copyNumber = 1; ; copyNumber += 1) {
    const suffix = copyNumber === 1 ? ' copy' : ` copy ${copyNumber}`;
    const prefix = base
      .slice(0, PLAYLIST_TITLE_MAX_LENGTH - suffix.length)
      .trimEnd();
    const candidate = `${prefix}${suffix}`;
    if (!taken.has(normalizedTitle(candidate))) return candidate;
  }
}
