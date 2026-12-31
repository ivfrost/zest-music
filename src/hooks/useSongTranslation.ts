import useMusicLocations from '@/hooks/useMusicLocation';
import { usePreferences } from '@/hooks/usePreferences';
import { USER_AGENT } from '@/lib/http';
import { getLyricsDatabase } from '@/lib/lyrics/database';
import type { ParsedLyrics } from '@/lib/lyrics/parse';
import { musicBrainzQueue } from '@/lib/musicbrainzQueue';
import { scriptName } from '@/lib/titles/script';
import {
  findArtistName,
  findEnglishAlbum,
  findEnglishTitle,
  useEnglishTitles,
} from '@/lib/titles/service';
import {
  type TranslationPlan,
  isForeignName,
  isForeignScript,
  keepLine,
  languageLabel,
  planFromWork,
  planTranslation,
} from '@/lib/translation/language';
import {
  missingPairs,
  modelId,
  translationRoute,
} from '@/lib/translation/models';
import { downloadPacks, useLanguagePacks } from '@/lib/translation/packs';
import {
  cachedTranslation,
  rememberLanguage,
  textHash,
  translateLines,
} from '@/lib/translation/translate';
import { createWorkLanguageFinder } from '@/lib/translation/workLanguage';
import type { Song } from '@/types/songs';
import { useEffect, useState } from 'react';
import { getTranslator } from '../../modules/translator';

export type TranslationProblem =
  /** This phone cannot run the translation engine. */
  | 'unsupported'
  /** Mozilla has no model for this pair. */
  | 'no-model'
  | 'missing-pack'
  | 'detect'
  | 'failed';

/** The longest a new song's lyrics wait for their translation. */
const HOLD_MS = 2000;

const PROBLEMS: Record<string, TranslationProblem> = {
  ERR_MISSING_PACK: 'missing-pack',
  ERR_DETECT: 'detect',
};

const problemOf = (error: unknown): TranslationProblem =>
  PROBLEMS[(error as { code?: string } | null)?.code ?? ''] ?? 'failed';

const findWorkLanguage = createWorkLanguageFinder({
  fetch: (url, init) => fetch(url, init),
  userAgent: USER_AGENT,
  queue: musicBrainzQueue,
});

/**
 * What the full player needs to offer and show a translation of one song. Every
 * result is tagged with what it was made from, so a late one is never shown for
 * another song or language.
 */
export function useSongTranslation(
  song: Song | undefined,
  lyrics: ParsedLyrics | null | undefined,
  active: boolean,
) {
  const { preferences, updatePreferences } = usePreferences();
  const { songs, artists, releaseById, artistNameById } = useMusicLocations();
  const englishTitles = useEnglishTitles();
  const target = preferences.translationTarget;
  const lookupAllowed = preferences.musicBrainzLookup;
  const translator = getTranslator();
  const packs = useLanguagePacks();

  const key = song ? song.identityKey || song.uri : '';
  const correctionKey = textHash(key);
  const chosen = preferences.sourceCorrections[correctionKey] ?? null;
  const lyricsText = lyrics?.lines.map(line => line.text).join('\n') ?? '';
  const release = song ? releaseById.get(song.releaseId) : undefined;
  // A single named after its song has no album line to translate.
  const album = release && release.title !== song?.title ? release.title : '';
  const performers = (song?.artistIds ?? []).map(id => ({
    id,
    name: artistNameById.get(id) ?? '',
    mbid: artists.find(artist => artist.id === id)?.musicBrainzId ?? null,
  }));
  // Lyrics still loading: wait, or the button would offer the title alone.
  const tag =
    active && song && lyrics !== undefined
      ? JSON.stringify([
          song.uri,
          song.title,
          album,
          performers.map(artist => artist.name),
          lyricsText,
          target,
          chosen,
        ])
      : null;

  const [attempt, setAttempt] = useState(0);
  const [found, setFound] = useState<{
    tag: string;
    plan: TranslationPlan | null;
    album: boolean;
  } | null>(null);
  const [names, setNames] = useState<{
    tag: string;
    artists: Record<string, string>;
    album: string | null;
  } | null>(null);
  const [trouble, setTrouble] = useState<{
    tag: string;
    problem: TranslationProblem;
  } | null>(null);
  const [noTitle, setNoTitle] = useState<string | null>(null);
  const [titleResult, setTitleResult] = useState<{
    tag: string;
    text: string;
  } | null>(null);
  const [lyricsResult, setLyricsResult] = useState<{
    tag: string;
    lines: string[];
  } | null>(null);

  const plan = found && found.tag === tag ? found.plan : null;
  // Translations also depend on the source, which MusicBrainz can refine.
  const resultTag = tag && plan ? `${tag}${plan.source}` : null;
  const source = plan?.source ?? null;
  const route = source ? translationRoute(source, target) : null;
  const missing = route ? missingPairs(route, packs.installed) : [];
  // What stops translating is derived, so a finished download clears it.
  const unavailable: TranslationProblem | null = !plan
    ? null
    : !translator?.isSupported()
      ? 'unsupported'
      : !source
        ? 'detect'
        : !route
          ? 'no-model'
          : missing.length > 0
            ? 'missing-pack'
            : null;
  const failure = trouble && trouble.tag === resultTag ? trouble.problem : null;
  const problem = unavailable ?? failure;
  const model = route ? modelId(route) : '';
  const send = (text: string) =>
    translator && route
      ? translator.translate(text, route)
      : Promise.reject(new Error('Unavailable'));
  const stored = target === 'en' ? englishTitles.get(key) : undefined;
  const nonLatinTitle = !!song && scriptName(song.title) !== null;
  // A MusicBrainz title needs no translation model.
  const publishedTitle =
    !!plan?.title &&
    target === 'en' &&
    (!!stored || (lookupAllowed && nonLatinTitle && noTitle !== resultTag));
  // Names are left alone unless the reader cannot make out their letters.
  const foreignArtists = plan
    ? performers.filter(artist => isForeignName(artist.name, target))
    : [];
  const foreignAlbum = !!plan && !!found?.album;
  const publishedName =
    lookupAllowed &&
    (foreignArtists.some(artist => artist.mbid) ||
      (foreignAlbum && target === 'en' && scriptName(album) !== null));
  const blocked = !!problem && !publishedTitle && !publishedName;
  const on = preferences.translateOn && !!plan && !blocked;

  // Source order: the user's correction, MusicBrainz, then detection.
  useEffect(() => {
    if (!tag || !song || !translator) return;
    let cancelled = false;

    let albumForeign = false;
    let albumLanguage: string | null = null;
    const show = async (planned: TranslationPlan | null) => {
      if (cancelled) return;
      // Foreign names alone are worth a button too.
      const namesOnly =
        !planned &&
        chosen !== target &&
        (albumForeign ||
          performers.some(
            artist => artist.mbid && isForeignName(artist.name, target),
          ));
      const next = namesOnly
        ? { title: false, lyrics: false, source: chosen ?? albumLanguage }
        : planned;
      setFound({ tag, plan: next, album: albumForeign });
      setTrouble(null);
    };

    const run = async () => {
      const db = await getLyricsDatabase();
      const detect = (text: string) => translator.detectLanguage(text);
      // Whole lyrics, once per song. An unsure answer is kept as none.
      const detectedLyrics =
        lyricsText && !chosen
          ? await rememberLanguage(
              db,
              song.uri,
              'detected',
              lyricsText,
              Date.now(),
              async () => {
                const result = await detect(lyricsText);
                return result && result.confidence >= 0.7 ? result.code : null;
              },
              // A failure is not "nothing found": ask again next time.
            ).catch(() => null)
          : null;
      if (album) {
        const albumPlan = planTranslation(
          {
            title: album,
            titleDetection: await detect(album).catch(() => null),
            forced: chosen,
          },
          target,
        );
        albumForeign = !!albumPlan?.title;
        albumLanguage = albumPlan?.source ?? null;
      }
      const text = {
        title: song.title,
        titleDetection: await detect(song.title).catch(() => null),
        lyrics: lyricsText || undefined,
        lyricsDetection: detectedLyrics
          ? { code: detectedLyrics, confidence: 1 }
          : null,
      };
      const detected = planTranslation({ ...text, forced: chosen }, target);
      const recording = song.musicBrainzRecordingId;
      if (chosen || !recording || !lyricsText) return show(detected);

      const work = (find: () => Promise<string | null>) =>
        rememberLanguage(db, song.uri, 'work', recording, Date.now(), find);
      // A stored answer holds whether or not translation is on.
      const stored = await work(() => Promise.reject()).catch(() => undefined);
      if (stored !== undefined) {
        return show(stored ? planFromWork(text, stored, target) : detected);
      }
      await show(detected);
      // Nothing is sent while translation is off, nor for words that are
      // plainly in the target already.
      if (!preferences.translateOn || !lookupAllowed) return;
      if (detectedLyrics === target) return;
      const found = await work(() => findWorkLanguage(recording));
      if (found) void show(planFromWork(text, found, target));
    };
    // Offline or busy: detection's answer stands. With no answer at all,
    // nothing is offered and nothing waits.
    run().catch(() => {
      if (!cancelled) {
        setFound(last =>
          last?.tag === tag ? last : { tag, plan: null, album: false },
        );
      }
    });
    return () => {
      cancelled = true;
    };
  }, [tag, attempt, lookupAllowed, preferences.translateOn]);

  const titleQuery = (of: Song) => ({
    key,
    releaseMbid: release?.musicBrainzId ?? null,
    artist: performers[0]?.name ?? '',
    album: release?.title ?? '',
    discNumber: of.discNumber,
    trackNumber: of.trackNumber,
    durationSeconds: of.duration,
    albumTracks: songs
      .filter(
        other =>
          other.releaseId === of.releaseId &&
          (other.discNumber ?? 1) === (of.discNumber ?? 1),
      )
      .map(other => ({
        trackNumber: other.trackNumber,
        durationSeconds: other.duration,
      })),
  });

  useEffect(() => {
    if (!on || !resultTag || !song || !plan) return;
    let cancelled = false;
    const source = plan.source ?? '';
    // A name that cannot be translated stays as it is; lyrics report faults.
    const machine = async (uri: string, text: string) =>
      problem
        ? null
        : cachedTranslation(
            await getLyricsDatabase(),
            { uri, kind: 'name', source, target, model },
            text,
            () => send(text),
          ).catch(() => null);
    const run = async () => {
      const translated: Record<string, string> = {};
      for (const artist of foreignArtists) {
        const published = artist.mbid
          ? await findArtistName(
              artist.mbid,
              target,
              `artist:${artist.id}:${target}`,
            )
          : null;
        // Never machine-translated: a band name would be read as a word.
        if (published) translated[artist.id] = published;
      }
      let albumTitle: string | null = null;
      if (foreignAlbum) {
        const albumKey = `album:${song.releaseId}`;
        if (target === 'en' && scriptName(album) !== null) {
          albumTitle = await findEnglishAlbum(titleQuery(song), albumKey);
        }
        albumTitle ??= await machine(albumKey, album);
      }
      if (!cancelled) {
        setNames({ tag: resultTag, artists: translated, album: albumTitle });
      }
    };
    run().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [on, problem, resultTag, foreignAlbum, lookupAllowed]);

  useEffect(() => {
    if (!on || problem || !resultTag || !song || !lyrics || !plan?.lyrics) {
      return;
    }
    let cancelled = false;
    const source = plan.source ?? '';
    const run = async () => {
      const value = await cachedTranslation(
        await getLyricsDatabase(),
        { uri: song.uri, kind: 'lyrics', source, target, model },
        lyricsText,
        async () => {
          const foreignScript = isForeignScript(plan.source, lyricsText);
          const out = await translateLines(
            lyrics.lines.map(line => line.text),
            send,
            async line =>
              keepLine(
                line,
                // Only Latin lines in Latin lyrics need asking about.
                !foreignScript && translator
                  ? await translator.detectLanguage(line).catch(() => null)
                  : null,
                { foreignScript, target },
              ),
          );
          return out.join('\n');
        },
      );
      if (!cancelled) {
        setLyricsResult({ tag: resultTag, lines: value.split('\n') });
      }
    };
    run().catch(error => {
      if (!cancelled) {
        setTrouble({ tag: resultTag, problem: problemOf(error) });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [on, problem, resultTag, plan?.lyrics]);

  useEffect(() => {
    if (!on || !resultTag || !song || !plan?.title || stored) return;
    let cancelled = false;
    const run = async () => {
      if (target === 'en' && lookupAllowed && nonLatinTitle) {
        const result = await findEnglishTitle(titleQuery(song));
        // A found title arrives through `stored`.
        if (cancelled || result.status === 'found') return;
        // Offline is not "none": leave it to be asked again.
        if (result.status === 'none') setNoTitle(resultTag);
      }
      if (problem) return;
      const source = plan.source ?? '';
      const value = await cachedTranslation(
        await getLyricsDatabase(),
        { uri: song.uri, kind: 'title', source, target, model },
        song.title,
        () => send(song.title),
      );
      if (!cancelled) setTitleResult({ tag: resultTag, text: value });
    };
    run().catch(error => {
      if (!cancelled) {
        setTrouble({ tag: resultTag, problem: problemOf(error) });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [on, problem, resultTag, plan?.title, stored, lookupAllowed]);

  // A new song waits for its translation instead of showing the original first.
  // Only until its lyrics were shown once: toggling later fades from them.
  const uri = song?.uri ?? null;
  const [shownUri, setShownUri] = useState<string | null>(null);
  const pending =
    preferences.translateOn &&
    !!translator &&
    !!tag &&
    !!lyrics &&
    (found?.tag !== tag ||
      (on && !problem && !!plan?.lyrics && lyricsResult?.tag !== resultTag));
  const holding = pending && shownUri !== uri;

  useEffect(() => {
    if (!uri || !lyrics) return;
    if (!pending) {
      setShownUri(uri);
      return;
    }
    const timer = setTimeout(() => setShownUri(uri), HOLD_MS);
    return () => clearTimeout(timer);
  }, [uri, pending, !!lyrics]);

  const translatedLines =
    on && plan?.lyrics && lyricsResult?.tag === resultTag
      ? lyricsResult.lines
      : null;
  const translatedTitle =
    on && plan?.title
      ? (stored ?? (titleResult?.tag === resultTag ? titleResult.text : null))
      : null;

  return {
    visible: !!plan,
    holding,
    artistNames: on && names?.tag === resultTag ? names.artists : {},
    albumTitle: on && names?.tag === resultTag ? names.album : null,
    label: languageLabel(plan?.source ?? null, target),
    target,
    chosen,
    on,
    problem,
    /** Nothing at all can be translated right now. */
    blocked,
    hasLyrics: !!plan?.lyrics,
    title: translatedTitle,
    /** A published English title is stored, so no model is needed for it. */
    hasPublishedTitle: !!stored,
    lyrics:
      translatedLines && lyrics
        ? {
            synced: lyrics.synced,
            lines: lyrics.lines.map((line, index) => {
              const translated = translatedLines[index];
              return translated && translated !== line.text
                ? { ...line, translation: translated }
                : line;
            }),
          }
        : null,
    /** True when turning on should first ask about MusicBrainz. */
    wantsLookupConsent:
      !lookupAllowed &&
      !stored &&
      target === 'en' &&
      ((!!plan?.title && nonLatinTitle) ||
        foreignArtists.length > 0 ||
        (foreignAlbum && scriptName(album) !== null)),
    setOn: (value: boolean) => void updatePreferences({ translateOn: value }),
    allowLookup: () => void updatePreferences({ musicBrainzLookup: true }),
    chooseSource: (language: string | null) => {
      const sourceCorrections = { ...preferences.sourceCorrections };
      if (language) sourceCorrections[correctionKey] = language;
      else delete sourceCorrections[correctionKey];
      void updatePreferences({ sourceCorrections });
    },
    chooseTarget: (language: string) =>
      void updatePreferences({ translationTarget: language }),
    retry: () => {
      setTrouble(null);
      setNoTitle(null);
      setAttempt(value => value + 1);
    },
    /** What a download would fetch, and its size. */
    missing,
    downloading: missing.some(pair => packs.downloading.includes(pair)),
    download: () => downloadPacks(missing),
  };
}

export type SongTranslation = ReturnType<typeof useSongTranslation>;
