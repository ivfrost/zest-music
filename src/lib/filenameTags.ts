import { artistMatchKey } from './musicMetadata';

/** Artist and title read from a name, before anyone confirms them. */
export type NameGuess = { artist: string; title: string };

const NOISE =
  '(?:official(?: (?:music video|lyric video|video|audio|visualizer))?|music video|lyric video|(?:19|20)\\d\\d (?:official )?(?:music )?video|visualizer|lyrics|audio|mv|hd|hq|4k(?: remaster(?:ed)?)?)';
const BRACKETED = `(?:\\(\\s*${NOISE}\\s*\\)|\\[\\s*${NOISE}\\s*\\]|【\\s*${NOISE}\\s*】)`;
const LEADING_NOISE = new RegExp(`^\\s*${BRACKETED}\\s*`, 'i');
const TRAILING_NOISE = new RegExp(`\\s*${BRACKETED}\\s*$`, 'i');

const VIDEO_ID = /\s*\[[A-Za-z0-9_-]{11}\]$/;
/** NewPipe numbers a duplicate download without a space. */
const COPY_NUMBER = /(?<=\S)\(\d{1,2}\)$/;
/** A leading zero, dot or bracket tells a track number from a name. */
const TRACK_NUMBER = /^(?:\d{1,3}[.)]|0\d{1,2})\s*(?:[-–—]\s+)?/;
const SEPARATOR = /\s+[-–—－]\s+/;
const FEATURING = /\s+(?:feat\.?|ft\.|featuring)\s+/i;
/** Recorder and podcast names. They are not listed, so never looked up. */
const NOT_AN_ARTIST =
  /^(?:track|audio|recording|voice|chapter|episode|part|lesson)\s*\d*$/i;
/** What NewPipe writes as `_`. */
const SANITIZED = '[\\n\\r|?*<":\\\\>/\']+';

/** yt-dlp writes forbidden characters as look-alikes. */
function restoreLookAlikes(text: string): string {
  return text
    .replace(/[：＂｜？＊＜＞]/g, character => character.normalize('NFKC'))
    .replace(/⧸/g, '/')
    .replace(/⧹/g, '\\');
}

function clean(name: string): string {
  let text = name
    .trim()
    .replace(VIDEO_ID, '')
    .replace(COPY_NUMBER, '')
    .replace(TRACK_NUMBER, '')
    // Left behind where a downloader had nothing before the dash.
    .replace(/^\s*[-–—]\s+/, '');
  let previous: string;
  do {
    previous = text;
    text = text.replace(LEADING_NOISE, '').replace(TRAILING_NOISE, '');
  } while (text !== previous);
  return text;
}

/** The one known artist a sanitized name can stand for. */
function unsanitize(
  artist: string,
  known: ReadonlyMap<string, string>,
): string | null {
  const pattern = new RegExp(
    `^${artistMatchKey(artist)
      .split('_')
      .map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join(SANITIZED)}$`,
  );
  const matches = [...known].filter(([key]) => pattern.test(key));
  return matches.length === 1 ? matches[0][1] : null;
}

/**
 * Reads "Artist - Title" from a file name or a title tag. Null when there is
 * nothing to split. `known` maps `artistMatchKey` to the spelling in use.
 */
export function parseName(
  name: string,
  known: ReadonlyMap<string, string>,
): NameGuess | null {
  const parts = clean(name).split(SEPARATOR);
  if (parts.length < 2) return null;

  const [first, ...rest] = parts;
  const [main, ...featured] = first.split(FEATURING);
  let artist = restoreLookAlikes(main.trim());
  let title = rest.join(' - ').trim();
  if (!artist || !title) return null;
  if (featured.length) title += ` (feat. ${featured.join(', ').trim()})`;

  const spelled =
    known.get(artistMatchKey(artist)) ??
    (artist.includes('_') ? unsanitize(artist, known) : null);
  if (spelled) artist = spelled;

  return NOT_AN_ARTIST.test(artist) ? null : { artist, title };
}
