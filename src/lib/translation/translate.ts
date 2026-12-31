/** Lives beside the lyrics, in the backup-excluded database. */
export const TRANSLATION_SCHEMA = `
  CREATE TABLE IF NOT EXISTS translations (
    uri TEXT NOT NULL,
    kind TEXT NOT NULL,
    source TEXT NOT NULL,
    target TEXT NOT NULL,
    text_hash TEXT NOT NULL,
    value TEXT NOT NULL,
    PRIMARY KEY (uri, kind, source, target, text_hash)
  );
  CREATE TABLE IF NOT EXISTS song_languages (
    uri TEXT NOT NULL,
    kind TEXT NOT NULL,
    input_hash TEXT NOT NULL,
    language TEXT,
    checked_at INTEGER NOT NULL,
    PRIMARY KEY (uri, kind)
  );
  CREATE TRIGGER IF NOT EXISTS translations_follow_lyrics
  AFTER DELETE ON lyrics
  BEGIN
    DELETE FROM translations WHERE uri = OLD.uri;
  END;
`;

const RETRY_NONE_MS = 30 * 24 * 60 * 60 * 1000;

export type TranslationDatabase = {
  runAsync(
    sql: string,
    ...params: (string | number | null)[]
  ): Promise<unknown>;
  getFirstAsync<T>(
    sql: string,
    ...params: (string | number | null)[]
  ): Promise<T | null>;
  getAllAsync<T>(sql: string): Promise<T[]>;
};

export type TranslationKey = {
  uri: string;
  kind: 'title' | 'lyrics' | 'name';
  /** From `modelId`: a newer model translates again. */
  model?: string;
  source: string;
  target: string;
};

/** FNV-1a. Only tells one version of a text from another. */
export function textHash(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
  }
  return `${text.length}-${hash.toString(16)}`;
}

/**
 * One output line per input line. `keep` marks lines already in the target
 * language, which are neither sent nor changed. Throws rather than return a
 * translation with holes.
 */
export async function translateLines(
  lines: readonly string[],
  translate: (text: string) => Promise<string>,
  keep?: (line: string) => Promise<boolean>,
): Promise<string[]> {
  const kept = keep ? await Promise.all(lines.map(keep)) : [];
  const send = lines.filter((_, index) => !kept[index]);
  if (send.length === 0) return [...lines];
  let out = (await translate(send.join('\n'))).split('\n');
  if (out.length !== send.length) {
    out = [];
    for (const line of send) out.push(await translate(line));
  }
  if (out.some(line => !line.trim())) throw new Error('Incomplete translation');
  let next = 0;
  return lines.map((line, index) => (kept[index] ? line : out[next++]));
}

/** Only a finished translation is stored. */
export async function cachedTranslation(
  db: TranslationDatabase | null,
  key: TranslationKey,
  sourceText: string,
  translate: () => Promise<string>,
): Promise<string> {
  const params = [
    key.uri,
    key.kind,
    key.source,
    key.target,
    textHash(key.model ? `${key.model}\n${sourceText}` : sourceText),
  ];
  const cached = await db?.getFirstAsync<{ value: string }>(
    `SELECT value FROM translations
     WHERE uri = ? AND kind = ? AND source = ? AND target = ? AND text_hash = ?`,
    ...params,
  );
  if (cached) return cached.value;
  const value = await translate();
  if (!value.trim()) throw new Error('Incomplete translation');
  await db?.runAsync(
    `INSERT OR REPLACE INTO translations
       (uri, kind, source, target, text_hash, value)
     VALUES (?, ?, ?, ?, ?, ?)`,
    ...params,
    value,
  );
  return value;
}

/**
 * A song's language from MusicBrainz or detection, asked for once per input.
 * "Nothing found" is remembered for 30 days. A thrown error is not remembered.
 */
export async function rememberLanguage(
  db: TranslationDatabase | null,
  uri: string,
  kind: 'work' | 'detected',
  input: string,
  now: number,
  find: () => Promise<string | null>,
): Promise<string | null> {
  const hash = textHash(input);
  const cached = await db?.getFirstAsync<{
    language: string | null;
    checkedAt: number;
  }>(
    `SELECT language, checked_at AS checkedAt FROM song_languages
     WHERE uri = ? AND kind = ? AND input_hash = ?`,
    uri,
    kind,
    hash,
  );
  if (cached && (cached.language || now - cached.checkedAt < RETRY_NONE_MS)) {
    return cached.language;
  }
  const language = await find();
  await db?.runAsync(
    `INSERT OR REPLACE INTO song_languages
       (uri, kind, input_hash, language, checked_at)
     VALUES (?, ?, ?, ?, ?)`,
    uri,
    kind,
    hash,
    language,
    now,
  );
  return language;
}

/**
 * Every translated title and name, one per line, by song URI or `album:<id>`.
 * Lets search match a translation as well as the original.
 */
export async function translatedNames(
  db: TranslationDatabase | null,
): Promise<Map<string, string>> {
  const rows =
    (await db?.getAllAsync<{ uri: string; value: string }>(
      `SELECT uri, value FROM translations
       WHERE kind IN ('title', 'name') ORDER BY rowid`,
    )) ?? [];
  const names = new Map<string, string>();
  for (const { uri, value } of rows) {
    const known = names.get(uri);
    names.set(uri, known ? `${known}\n${value}` : value);
  }
  return names;
}
