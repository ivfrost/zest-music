import type { LibraryDatabase } from '@/db/library';
import * as schema from '@/db/schema';
import { indexAudioFiles } from '@/lib/musicIndexer';
import { artistMatchKey } from '@/lib/musicMetadata';
import { type Suggestion, suggestNames } from '@/lib/songNames';
import { eq, inArray } from 'drizzle-orm';

import { checkRows } from './checkRows';
import { confirmNames } from './confirm';
import { downloadCover, lookUpName } from './service';

export type NameDecision = typeof schema.songNames.$inferInsert;

/** Suggestions waiting, names applied, and songs never to be suggested. */
export async function readNames(db: LibraryDatabase): Promise<{
  suggestions: Suggestion[];
  accepted: NameDecision[];
  skipped: NameDecision[];
}> {
  const [songs, decisions, tagged] = await Promise.all([
    db
      .select({
        uri: schema.songs.uri,
        fileName: schema.songs.fileName,
        tagTitle: schema.songs.tagTitle,
        artistSource: schema.songs.artistSource,
      })
      .from(schema.songs),
    db.select().from(schema.songNames),
    db
      .selectDistinct({ name: schema.artists.name })
      .from(schema.songs)
      .innerJoin(
        schema.releaseArtists,
        eq(schema.releaseArtists.releaseId, schema.songs.releaseId),
      )
      .innerJoin(
        schema.artists,
        eq(schema.artists.id, schema.releaseArtists.artistId),
      )
      .where(eq(schema.songs.artistSource, 'tag')),
  ]);
  const accepted = decisions.filter(row => row.status === 'accepted');
  const known = new Map(
    [...tagged.map(row => row.name), ...accepted.map(row => row.artist)].map(
      name => [artistMatchKey(name), name],
    ),
  );
  const uris = new Set(songs.map(song => song.uri));
  return {
    suggestions: suggestNames(
      songs.flatMap(song =>
        song.fileName ? [{ ...song, fileName: song.fileName }] : [],
      ),
      known,
      new Set(decisions.map(row => row.uri)),
    ),
    accepted: accepted.filter(row => uris.has(row.uri)),
    skipped: decisions.filter(
      row => row.status === 'skipped' && uris.has(row.uri),
    ),
  };
}

/** Reads these files again, so there is one path that writes song names. */
async function reindex(
  db: LibraryDatabase,
  uris: readonly string[],
): Promise<void> {
  const songs = await db
    .select({
      uri: schema.songs.uri,
      name: schema.songs.fileName,
      size: schema.songs.size,
      lastModified: schema.songs.lastModified,
    })
    .from(schema.songs)
    .where(inArray(schema.songs.uri, [...uris]));
  await indexAudioFiles(
    db,
    songs.flatMap(song => (song.name ? [{ ...song, name: song.name }] : [])),
    () => {},
  );
}

export async function saveNameDecisions(
  db: LibraryDatabase,
  decisions: readonly NameDecision[],
): Promise<void> {
  for (const decision of decisions) {
    await db
      .insert(schema.songNames)
      .values(decision)
      .onConflictDoUpdate({ target: schema.songNames.uri, set: decision });
  }
  await reindex(
    db,
    decisions.flatMap(row => (row.status === 'accepted' ? [row.uri] : [])),
  );
}

export async function undoNameDecisions(
  db: LibraryDatabase,
  uris: string[],
): Promise<void> {
  await db.delete(schema.songNames).where(inArray(schema.songNames.uri, uris));
  await reindex(db, uris);
}

/** An applied name whose album or cover was never settled. */
export function needsDetails(row: NameDecision): boolean {
  return (
    row.status === 'accepted' &&
    (row.album == null ||
      (!row.album && row.artworkUri == null) ||
      (!!row.releaseGroupMusicBrainzId && row.artworkUri == null))
  );
}

/** Adds what one applied name lacks. Returns true when its song changed. */
export async function completeName(
  db: LibraryDatabase,
  row: NameDecision,
): Promise<boolean> {
  const { album, albumType, releaseGroupMusicBrainzId, artworkUri } =
    await confirmNames(
      row,
      true,
      (artist, title) => lookUpName(row.uri, artist, title),
      downloadCover,
    );
  await db
    .update(schema.songNames)
    .set({ album, albumType, releaseGroupMusicBrainzId, artworkUri })
    .where(eq(schema.songNames.uri, row.uri));
  if (!album && !artworkUri) return false;
  // Now, not at the end of a run: leaving must not strand it.
  await reindex(db, [row.uri]);
  return true;
}

/** Completes every applied name that lacks its album or cover. */
export async function completeNames(
  db: LibraryDatabase,
  cancelled: () => boolean,
  started: () => void,
): Promise<{ changed: boolean; failed: number }> {
  const rows = (await db.select().from(schema.songNames)).filter(needsDetails);
  let changed = false;
  const failed = await checkRows(
    rows,
    async row => {
      started();
      changed = (await completeName(db, row)) || changed;
    },
    cancelled,
  );
  return { changed, failed };
}
