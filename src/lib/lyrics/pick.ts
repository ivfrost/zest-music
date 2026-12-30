import { parseLyrics } from './parse';

export type FoundLyrics = { raw: string; source: 'sidecar' | 'embedded' };

/** Synced beats plain. At equal kind, the sidecar beats the embedded text. */
export function pickLyrics(
  sidecar: string | null,
  embedded: readonly string[],
): FoundLyrics | null {
  const candidates: FoundLyrics[] = [
    ...(sidecar === null ? [] : [{ raw: sidecar, source: 'sidecar' as const }]),
    ...embedded.map(raw => ({ raw, source: 'embedded' as const })),
  ];

  let plain: FoundLyrics | null = null;
  for (const candidate of candidates) {
    const parsed = parseLyrics(candidate.raw);
    if (parsed?.synced) return candidate;
    if (parsed) plain ??= candidate;
  }
  return plain;
}

/** LRC text from timed lines, with timestamps in milliseconds. */
export function lrcFromSync(
  lines: readonly { text: string; timestamp?: number }[],
): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return lines
    .map(line => {
      const centiseconds = Math.round((line.timestamp ?? 0) / 10);
      const minutes = Math.floor(centiseconds / 6000);
      const seconds = Math.floor(centiseconds / 100) % 60;
      return `[${pad(minutes)}:${pad(seconds)}.${pad(centiseconds % 100)}]${line.text.trim()}`;
    })
    .join('\n');
}
