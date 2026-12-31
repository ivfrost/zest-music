import { scriptName } from '@/lib/titles/script';

export type Detection = { code: string; confidence: number } | null | undefined;

export type SongText = {
  title: string;
  titleDetection?: Detection;
  lyrics?: string;
  lyricsDetection?: Detection;
  /** From the user or MusicBrainz; detection is then ignored. */
  forced?: string | null;
};

/** Which parts need translating, and from what. A null source is unknown. */
export type TranslationPlan = {
  title: boolean;
  lyrics: boolean;
  source: string | null;
};

const CONFIDENT = 0.7;
/** A few Latin words are easy to mistake for another language. */
const CONFIDENT_SHORT = 0.9;
const SHORT_LATIN_LETTERS = 12;
const NON_LATIN = ['ru', 'uk', 'bg', 'ja', 'zh', 'ko', 'ar', 'el', 'he', 'hi'];

/** `foreign` is false when in doubt about Latin text. */
function judge(text: string, detection: Detection, target: string) {
  const nonLatin = scriptName(text) !== null;
  const short =
    !nonLatin && text.replace(/[^\p{L}]/gu, '').length < SHORT_LATIN_LETTERS;
  const sure =
    !!detection &&
    detection.code !== 'und' &&
    detection.confidence >= (nonLatin ? CONFIDENT : CONFIDENT_SHORT) &&
    !short;
  if (sure) {
    return { foreign: detection.code !== target, source: detection.code };
  }
  return {
    foreign: nonLatin && !NON_LATIN.includes(target),
    source: null,
  };
}

/** Null when there is nothing to translate. */
export function planTranslation(
  song: SongText,
  target: string,
): TranslationPlan | null {
  const { forced } = song;
  if (forced) {
    // Still a plan, so a correction can be undone from the button.
    if (forced === target) {
      return { title: false, lyrics: false, source: forced };
    }
    const latin = scriptName(song.title) === null;
    const already =
      (latin && NON_LATIN.includes(forced)) ||
      judge(song.title, song.titleDetection, target).source === target;
    const lyrics = !!song.lyrics;
    return already && !lyrics
      ? null
      : { title: !already, lyrics, source: forced };
  }
  const title = judge(song.title, song.titleDetection, target);
  const lyrics = song.lyrics
    ? judge(song.lyrics, song.lyricsDetection, target)
    : null;
  if (!title.foreign && !lyrics?.foreign) return null;
  return {
    title: title.foreign,
    lyrics: !!lyrics?.foreign,
    source: lyrics?.foreign ? lyrics.source : title.source,
  };
}

/**
 * The plan once MusicBrainz has named the language of the words. Words already
 * in the target need nothing, so only the title is still judged.
 */
export function planFromWork(
  song: SongText,
  work: string,
  target: string,
): TranslationPlan | null {
  return work === target
    ? planTranslation({ ...song, lyrics: undefined, forced: null }, target)
    : planTranslation({ ...song, forced: work }, target);
}

/** An artist name is translated only out of an alphabet the reader lacks. */
export function isForeignName(name: string, target: string): boolean {
  return !NON_LATIN.includes(target) && scriptName(name) !== null;
}

/** Whether Latin lines are outsiders in these lyrics. */
export function isForeignScript(source: string | null, lyrics: string) {
  if (source) return NON_LATIN.includes(source);
  const letters = lyrics.match(/\p{L}/gu) ?? [];
  const latin = letters.filter(letter => scriptName(letter) === null);
  return latin.length * 2 < letters.length;
}

/** True for a lyric line that needs no translation. */
export function keepLine(
  line: string,
  detection: Detection,
  { foreignScript, target }: { foreignScript: boolean; target: string },
): boolean {
  if (!/\p{L}/u.test(line)) return true;
  // A Latin line inside lyrics of another script, read into a Latin one.
  if (foreignScript && !NON_LATIN.includes(target)) {
    if (scriptName(line) === null) return true;
  }
  const { foreign, source } = judge(line, detection, target);
  return !foreign && source === target;
}

export function languageLabel(source: string | null, target: string): string {
  return `${source ? source.toUpperCase() : 'Auto'} → ${target.toUpperCase()}`;
}
