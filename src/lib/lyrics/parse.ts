export type LyricLine = {
  timeSeconds: number | null;
  text: string;
  /** Shown under the text. Never stored in place of it. */
  translation?: string;
};
export type ParsedLyrics = { synced: boolean; lines: LyricLine[] };

const TIME_TAG = /^\s*\[(\d{1,3}):([0-5]?\d(?:[.:]\d{1,3})?)\]/;
/** LRC header tags such as `[ar:Name]`. `[Chorus]` is text and stays. */
const HEADER_TAG =
  /^\s*\[(ar|al|ti|au|by|offset|length|re|ve|tool|la|id):[^\]]*\]\s*$/i;
const OFFSET_TAG = /^\s*\[offset:\s*([+-]?\d+)\s*\]/im;
const WORD_TAG = /<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g;

/**
 * Reads LRC or plain text. Lyrics with any time tag are synced, and untimed
 * lines are then dropped. Returns null when there is no text.
 */
export function parseLyrics(raw: string): ParsedLyrics | null {
  const text = raw.replace(/^\uFEFF/, '');
  // A positive offset shows lines earlier.
  const offset = Number(OFFSET_TAG.exec(text)?.[1] ?? 0) / 1000;
  const timed: LyricLine[] = [];
  const plain: LyricLine[] = [];
  let synced = false;

  for (const source of text.split(/\r\n|\r|\n/)) {
    if (HEADER_TAG.test(source)) continue;
    let rest = source;
    const times: number[] = [];
    let match = TIME_TAG.exec(rest);
    while (match) {
      const seconds =
        Number(match[1]) * 60 + Number(match[2].replace(':', '.'));
      times.push(Math.max(0, seconds - offset));
      rest = rest.slice(match[0].length);
      match = TIME_TAG.exec(rest);
    }
    const line = rest.replace(WORD_TAG, '').replace(/\s+/g, ' ').trim();
    if (times.length > 0) synced = true;
    if (!line) continue;
    for (const timeSeconds of times) timed.push({ timeSeconds, text: line });
    plain.push({ timeSeconds: null, text: line });
  }

  const lines = synced
    ? timed.sort((a, b) => (a.timeSeconds ?? 0) - (b.timeSeconds ?? 0))
    : plain;
  return lines.length > 0 ? { synced, lines } : null;
}
