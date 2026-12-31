import { describe, expect, it } from 'vitest';
import {
  downloadMegabytes,
  missingPairs,
  modelFiles,
  modelId,
  translationRoute,
} from './models';

describe('translation models', () => {
  it('goes directly to and from English', () => {
    expect(translationRoute('ru', 'en')).toEqual(['ru-en']);
    expect(translationRoute('en', 'de')).toEqual(['en-de']);
  });

  it('meets in English for any other two languages', () => {
    expect(translationRoute('ru', 'es')).toEqual(['ru-en', 'en-es']);
  });

  it('has no route for a language without a model', () => {
    expect(translationRoute('tlh', 'en')).toBeNull();
    expect(translationRoute('ru', 'ru')).toBeNull();
  });

  it('asks only for what is not downloaded', () => {
    expect(missingPairs(['ru-en', 'en-es'], ['ru-en'])).toEqual(['en-es']);
  });

  it('pins every file to a checksum and an HTTPS address', () => {
    for (const file of modelFiles('ru-en')) {
      expect(file.url).toMatch(/^https:\/\/storage\.googleapis\.com\//);
      expect(file.md5).toMatch(/^[A-Za-z0-9+/]{22}==$/);
      expect(file.size).toBeGreaterThan(0);
    }
    expect(
      modelFiles('ru-en')
        .map(file => file.role)
        .sort(),
    ).toEqual(['lexicalShortlist', 'model', 'vocab']);
  });

  it('counts the download across a route', () => {
    const one = downloadMegabytes(['ru-en']);
    expect(one).toBeGreaterThan(10);
    expect(downloadMegabytes(['ru-en', 'en-es'])).toBeGreaterThan(one);
  });

  it('names the models a translation came from', () => {
    expect(modelId(['ru-en'])).not.toBe(modelId(['ru-en', 'en-es']));
  });
});
