import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import {
  TRANSLATION_SCHEMA,
  type TranslationDatabase,
  cachedTranslation,
  rememberLanguage,
  translateLines,
  translatedNames,
} from './translate';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');

function database() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('CREATE TABLE lyrics (uri TEXT PRIMARY KEY, raw TEXT)');
  sqlite.exec(TRANSLATION_SCHEMA);
  const db: TranslationDatabase = {
    runAsync: async (sql, ...params) => sqlite.prepare(sql).run(...params),
    getAllAsync: async <T>(sql: string) => sqlite.prepare(sql).all() as T[],
    getFirstAsync: async <T>(
      sql: string,
      ...params: (string | number | null)[]
    ) => (sqlite.prepare(sql).get(...params) as T) ?? null,
  };
  const count = () =>
    sqlite.prepare('SELECT count(*) AS n FROM translations').get().n;
  return { db, sqlite, count };
}

const key = {
  uri: 'u',
  kind: 'lyrics' as const,
  source: 'ru',
  target: 'en',
};
const echo = () => {
  const calls: string[] = [];
  return {
    calls,
    run: async (text: string) => {
      calls.push(text);
      return text.toUpperCase();
    },
  };
};

describe('lyrics translation', () => {
  it('sends the song once and keeps one line per line', async () => {
    const { run, calls } = echo();
    expect(await translateLines(['a', 'b'], run)).toEqual(['A', 'B']);
    expect(calls).toEqual(['a\nb']);
  });

  it('leaves kept lines unchanged and sends only the rest', async () => {
    const { run, calls } = echo();
    const lines = await translateLines(
      ['a', 'keep', 'b'],
      run,
      async line => line === 'keep',
    );
    expect(lines).toEqual(['A', 'keep', 'B']);
    expect(calls).toEqual(['a\nb']);
  });

  it('sends nothing when every line is kept', async () => {
    const { run, calls } = echo();
    expect(await translateLines(['a'], run, async () => true)).toEqual(['a']);
    expect(calls).toEqual([]);
  });

  it('goes line by line when the counts differ', async () => {
    const calls: string[] = [];
    const lines = await translateLines(['a', 'b'], async text => {
      calls.push(text);
      return text.includes('\n') ? 'joined' : text.toUpperCase();
    });
    expect(lines).toEqual(['A', 'B']);
    expect(calls).toHaveLength(3);
  });

  it('fails rather than return a partial translation', async () => {
    await expect(
      translateLines(['a', 'b'], async text => (text === 'a' ? 'A' : '')),
    ).rejects.toThrow();
  });
});

describe('translation cache', () => {
  it('is keyed by song, source, target and text', async () => {
    const { db } = database();
    const { run, calls } = echo();
    const get = (change: Partial<typeof key> = {}, text = 'a') =>
      cachedTranslation(db, { ...key, ...change }, text, () => run(text));
    await get();
    expect(await get()).toBe('A');
    expect(calls).toHaveLength(1);
    await get({}, 'b');
    await get({ source: 'uk' });
    await get({ target: 'es' });
    await get({ uri: 'v' });
    expect(calls).toHaveLength(5);
  });

  it('is deleted with the lyrics', async () => {
    const { db, sqlite, count } = database();
    sqlite.exec("INSERT INTO lyrics VALUES ('u', 'a')");
    await cachedTranslation(db, key, 'a', async () => 'A');
    sqlite.exec('DELETE FROM lyrics');
    expect(count()).toBe(0);
  });

  it('keeps nothing from a failure', async () => {
    const { db, count } = database();
    await expect(
      cachedTranslation(db, key, 'a', async () => {
        throw new Error('nope');
      }),
    ).rejects.toThrow();
    expect(count()).toBe(0);
  });
});

describe('remembered song language', () => {
  const day = 24 * 60 * 60 * 1000;

  it('asks once, and again about nothing found after 30 days', async () => {
    const { db } = database();
    let asked = 0;
    const get = (now: number) =>
      rememberLanguage(db, 'u', 'work', 'rec', now, async () => {
        asked += 1;
        return null;
      });
    await get(0);
    await get(29 * day);
    expect(asked).toBe(1);
    await get(31 * day);
    expect(asked).toBe(2);
  });

  it('keeps a found language until its input changes', async () => {
    const { db } = database();
    let asked = 0;
    const get = (input: string) =>
      rememberLanguage(db, 'u', 'detected', input, 99 * day, async () => {
        asked += 1;
        return 'ru';
      });
    expect(await get('a')).toBe('ru');
    expect(await get('a')).toBe('ru');
    await get('b');
    expect(asked).toBe(2);
  });
});

describe('translated names for search', () => {
  it('lists titles and names by what they belong to, not lyrics', async () => {
    const { db, sqlite } = database();
    const add = (uri: string, kind: string, value: string) =>
      sqlite
        .prepare(`INSERT INTO translations VALUES (?, ?, 'ru', 'en', ?, ?)`)
        .run(uri, kind, value, value);
    add('song', 'title', 'River');
    add('song', 'title', 'The River');
    add('album:1', 'name', 'Paper City');
    add('song', 'lyrics', 'words');
    expect(await translatedNames(db)).toEqual(
      new Map([
        ['song', 'River\nThe River'],
        ['album:1', 'Paper City'],
      ]),
    );
    expect(await translatedNames(null)).toEqual(new Map());
  });
});
