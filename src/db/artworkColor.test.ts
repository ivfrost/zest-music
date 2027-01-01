import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { readArtworkColor, writeArtworkColor } from '@/db/artworkColor';
import { type LibraryDatabase, findOrCreateRelease } from '@/db/library';
import { drizzle } from 'drizzle-orm/sqlite-proxy';
import { describe, expect, it, vi } from 'vitest';

vi.mock('expo-crypto', async () => ({
  randomUUID: (await import('node:crypto')).randomUUID,
}));
vi.mock('@/db/privateDb', () => ({ getAllSongStats: () => new Map() }));

vi.stubGlobal('__DEV__', false);

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');

/** An in-memory library built by the app's generated migrations. */
function database(): LibraryDatabase {
  const sqlite = new DatabaseSync(':memory:');
  for (const name of readdirSync('drizzle', { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)
    .sort()) {
    const migration = readFileSync(`drizzle/${name}/migration.sql`, 'utf8');
    for (const statement of migration.split('--> statement-breakpoint')) {
      sqlite.exec(statement);
    }
  }
  const all = (query: string, params: unknown[]): unknown[][] =>
    sqlite
      .prepare(query)
      .all(...params)
      .map((row: object) => Object.values(row));
  return drizzle({
    all: async (query: string, params: unknown[]) => all(query, params),
    get: async (query: string, params: unknown[]) => all(query, params)[0],
    run: async (query: string, params: unknown[]) =>
      sqlite.prepare(query).run(...params),
  } as never) as unknown as LibraryDatabase;
}

const release = (artworkUri: string | null) => ({
  title: 'Album',
  type: 'album' as const,
  musicBrainzId: null,
  musicBrainzReleaseGroupId: null,
  artworkUri,
  releaseYear: 2001,
});

describe('artwork color column', () => {
  it('is empty until written, then read by cover', async () => {
    const db = database();
    await findOrCreateRelease(db, release('file:///a.jpg'));

    expect(await readArtworkColor(db, 'file:///a.jpg')).toBeNull();
    await writeArtworkColor(db, 'file:///a.jpg', '#112233');
    expect(await readArtworkColor(db, 'file:///a.jpg')).toBe('#112233');
  });

  it('survives a rescan that keeps the cover', async () => {
    const db = database();
    await findOrCreateRelease(db, release('file:///a.jpg'));
    await writeArtworkColor(db, 'file:///a.jpg', '#112233');

    await findOrCreateRelease(db, release('file:///a.jpg'));
    await findOrCreateRelease(db, release(null));

    expect(await readArtworkColor(db, 'file:///a.jpg')).toBe('#112233');
  });

  it('is reset when the cover changes', async () => {
    const db = database();
    await findOrCreateRelease(db, release('file:///a.jpg'));
    await writeArtworkColor(db, 'file:///a.jpg', '#112233');

    await findOrCreateRelease(db, release('file:///b.jpg'));

    expect(await readArtworkColor(db, 'file:///b.jpg')).toBeNull();
    await findOrCreateRelease(db, release('file:///a.jpg'));
    expect(await readArtworkColor(db, 'file:///a.jpg')).toBeNull();
  });

  it('ignores a write for a cover no release uses anymore', async () => {
    const db = database();
    await findOrCreateRelease(db, release('file:///b.jpg'));

    await writeArtworkColor(db, 'file:///a.jpg', '#112233');

    expect(await readArtworkColor(db, 'file:///b.jpg')).toBeNull();
  });
});
