import { describe, expect, it } from 'vitest';
import {
  isForeignScript,
  keepLine,
  languageLabel,
  planFromWork,
  planTranslation,
} from './language';

const ru = { code: 'ru', confidence: 0.99 };
const en = { code: 'en', confidence: 0.99 };
const unsure = { code: 'bg', confidence: 0.4 };

describe('translation plan', () => {
  it('translates foreign title and lyrics from the lyrics language', () => {
    expect(
      planTranslation(
        {
          title: 'Река',
          titleDetection: unsure,
          lyrics: 'текст',
          lyricsDetection: ru,
        },
        'en',
      ),
    ).toEqual({ title: true, lyrics: true, source: 'ru' });
  });

  it('translates only the title when there are no lyrics', () => {
    expect(
      planTranslation({ title: 'Тихое утро', titleDetection: ru }, 'en'),
    ).toEqual({ title: true, lyrics: false, source: 'ru' });
  });

  it('offers nothing when everything is in the target language', () => {
    expect(
      planTranslation(
        {
          title: 'Silver Kettle',
          titleDetection: en,
          lyrics: 'words',
          lyricsDetection: en,
        },
        'en',
      ),
    ).toBeNull();
  });

  it('leaves the source open for unsure non-Latin text', () => {
    expect(
      planTranslation({ title: 'Река', titleDetection: unsure }, 'en'),
    ).toEqual({ title: true, lyrics: false, source: null });
  });

  it('ignores unsure or short Latin titles', () => {
    expect(
      planTranslation(
        { title: 'Oak', titleDetection: { code: 'de', confidence: 0.95 } },
        'en',
      ),
    ).toBeNull();
    expect(
      planTranslation(
        { title: 'Lanterns Of The Harbor', titleDetection: unsure },
        'en',
      ),
    ).toBeNull();
  });

  it('respects a non-English target', () => {
    expect(
      planTranslation(
        { title: 'x', lyrics: 'some english words', lyricsDetection: en },
        'ru',
      ),
    ).toEqual({ title: false, lyrics: true, source: 'en' });
  });

  it('takes a known source over detection', () => {
    expect(
      planTranslation(
        { title: 'Oak', lyrics: 'la', lyricsDetection: en, forced: 'es' },
        'en',
      ),
    ).toEqual({ title: true, lyrics: true, source: 'es' });
  });

  it('leaves a title that cannot be in the known source', () => {
    expect(
      planTranslation({ title: 'Hello', lyrics: 'слова', forced: 'ru' }, 'en'),
    ).toEqual({ title: false, lyrics: true, source: 'ru' });
    expect(
      planTranslation(
        {
          title: 'Silver Kettle Over The Water',
          titleDetection: en,
          forced: 'es',
        },
        'en',
      ),
    ).toBeNull();
  });

  it('keeps the button when the user says the song needs none', () => {
    expect(planTranslation({ title: 'Река', forced: 'en' }, 'en')).toEqual({
      title: false,
      lyrics: false,
      source: 'en',
    });
  });

  it('knows when Latin lines are foreign to the lyrics’ script', () => {
    expect(isForeignScript('es', 'una línea\nοκ')).toBe(false);
    expect(isForeignScript('ru', 'Oh yeah')).toBe(true);
    expect(isForeignScript(null, 'una línea larga en español\nок')).toBe(false);
    expect(isForeignScript(null, 'Бумажный город\nyeah')).toBe(true);
  });

  it('keeps lines that are already in the target language', () => {
    const foreign = { foreignScript: true, target: 'en' };
    expect(keepLine('Oh yeah', null, foreign)).toBe(true);
    expect(keepLine('Река', null, foreign)).toBe(false);
    expect(keepLine('—', null, foreign)).toBe(true);
    const latin = { foreignScript: false, target: 'en' };
    expect(keepLine('I will always love you', en, latin)).toBe(true);
    expect(keepLine('Te quiero', en, latin)).toBe(false);
  });

  it('labels languages by code, or Auto', () => {
    expect(languageLabel('ru', 'en')).toBe('RU → EN');
    expect(languageLabel(null, 'en')).toBe('Auto → EN');
  });
});

describe('plan from the work language', () => {
  const lyrics = { title: 'Река', titleDetection: ru, lyrics: 'words' };

  it('translates the words from that language', () => {
    expect(planFromWork(lyrics, 'uk', 'en')).toEqual({
      title: true,
      lyrics: true,
      source: 'uk',
    });
  });

  it('offers nothing for a song already in the target', () => {
    expect(
      planFromWork(
        { title: 'Silver Kettle', titleDetection: en, lyrics: 'words' },
        'en',
        'en',
      ),
    ).toBeNull();
  });

  it('still translates a foreign title over words in the target', () => {
    expect(planFromWork(lyrics, 'en', 'en')).toEqual({
      title: true,
      lyrics: false,
      source: 'ru',
    });
  });
});
