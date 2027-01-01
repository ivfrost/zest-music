import { getAllSongStats } from '@/db/privateDb';
import * as schema from '@/db/schema';
import { nameCollator } from '@/lib/collator';
import { artworkModeCover, chosenFavoritesCover } from '@/lib/favoritesCover';
import { artistMatchKey } from '@/lib/musicMetadata';
import { releaseWithArtists } from '@/lib/songNames';
import {
  normalizeDiscNumber,
  normalizeTrackNumber,
  trackBaseKey,
} from '@/lib/trackIdentity';
import type { Artist } from '@/types/artists';
import type { ReleaseSummary, ReleaseType } from '@/types/releases';
import type { Song } from '@/types/songs';
import {
  and,
  eq,
  inArray,
  isNull,
  like,
  notInArray,
  or,
  sql,
} from 'drizzle-orm';
import type { drizzle } from 'drizzle-orm/expo-sqlite';
import { randomUUID } from 'expo-crypto';

export type LibraryDatabase = ReturnType<typeof drizzle>;

export interface ReleaseInput {
  title: string;
  type: ReleaseType;
  musicBrainzId: string | null;
  musicBrainzReleaseGroupId: string | null;
  artworkUri: string | null;
  releaseYear: number | null;
  /** Set for a release without an album: only these artists may share it. */
  artistIds?: readonly string[];
}

/** Returns the id of the matching release, creating it when absent. */
export async function findOrCreateRelease(
  db: LibraryDatabase,
  input: ReleaseInput,
): Promise<string> {
  const {
    title,
    type,
    musicBrainzId,
    musicBrainzReleaseGroupId,
    artworkUri,
    releaseYear,
  } = input;

  const byMusicBrainzId = musicBrainzId
    ? await db
        .select({ id: schema.releases.id })
        .from(schema.releases)
        .where(eq(schema.releases.musicBrainzId, musicBrainzId))
        .limit(1)
    : [];
  const existing = input.artistIds
    ? await findByArtists(db, title, type, input.artistIds)
    : (byMusicBrainzId[0] ??
      (
        await db
          .select({ id: schema.releases.id })
          .from(schema.releases)
          .where(
            and(
              eq(schema.releases.title, title),
              eq(schema.releases.type, type),
            ),
          )
          .limit(1)
      )[0]);

  if (existing) {
    if (
      musicBrainzId ||
      musicBrainzReleaseGroupId ||
      artworkUri ||
      releaseYear != null
    ) {
      await db
        .update(schema.releases)
        .set({
          musicBrainzId,
          musicBrainzReleaseGroupId,
          ...(artworkUri
            ? {
                artworkUri,
                // SQLite reads the old row here: a changed cover drops its color.
                artworkColor: sql`CASE WHEN ${schema.releases.artworkUri} = ${artworkUri} THEN ${schema.releases.artworkColor} END`,
              }
            : {}),
          ...(releaseYear != null ? { releaseYear } : {}),
        })
        .where(eq(schema.releases.id, existing.id));
    }
    return existing.id;
  }

  const id = randomUUID();
  await db.insert(schema.releases).values({
    id,
    title,
    type,
    artworkUri,
    musicBrainzId,
    musicBrainzReleaseGroupId,
    releaseYear,
  });
  if (__DEV__)
    console.info('[MusicLibrary] Created release', {
      id,
      title,
      type,
      artworkUri,
      musicBrainzId,
      musicBrainzReleaseGroupId,
      releaseYear,
    });
  return id;
}

async function findByArtists(
  db: LibraryDatabase,
  title: string,
  type: ReleaseType,
  artistIds: readonly string[],
): Promise<{ id: string } | undefined> {
  const links = await db
    .select({
      releaseId: schema.releaseArtists.releaseId,
      artistId: schema.releaseArtists.artistId,
    })
    .from(schema.releaseArtists)
    .innerJoin(
      schema.releases,
      eq(schema.releases.id, schema.releaseArtists.releaseId),
    )
    .where(
      and(eq(schema.releases.title, title), eq(schema.releases.type, type)),
    );
  const id = releaseWithArtists(links, artistIds);
  return id ? { id } : undefined;
}

type ArtistRow = {
  id: string;
  name: string;
  musicBrainzId: string | null;
};

/** Returns ids for each name, creating artists that are not indexed yet. */
export async function findOrCreateArtists(
  db: LibraryDatabase,
  names: string[],
  musicBrainzIds: (string | null)[],
): Promise<string[]> {
  const rows: ArtistRow[] = await db
    .select({
      id: schema.artists.id,
      name: schema.artists.name,
      musicBrainzId: schema.artists.musicBrainzId,
    })
    .from(schema.artists);
  const byMusicBrainzId = new Map<string, ArtistRow>();
  const byNameKey = new Map<string, ArtistRow[]>();
  const index = (row: ArtistRow) => {
    if (row.musicBrainzId) byMusicBrainzId.set(row.musicBrainzId, row);
    const key = artistMatchKey(row.name);
    const bucket = byNameKey.get(key);
    if (bucket) bucket.push(row);
    else byNameKey.set(key, [row]);
  };
  for (const row of rows) index(row);

  const ids: string[] = [];

  for (const [nameIndex, name] of names.entries()) {
    const musicBrainzId = musicBrainzIds[nameIndex] ?? null;
    const candidates = byNameKey.get(artistMatchKey(name)) ?? [];
    // A MusicBrainz id wins. Otherwise reuse a row with no id, then a row
    // whose id matches, and only fall back to another null-id row when this
    // file has no id to conflict with.
    let existing = musicBrainzId
      ? byMusicBrainzId.get(musicBrainzId)
      : undefined;
    if (!existing) {
      existing = candidates.find(
        candidate =>
          !candidate.musicBrainzId ||
          (musicBrainzId != null && candidate.musicBrainzId === musicBrainzId),
      );
    }
    if (!existing && !musicBrainzId) existing = candidates[0];

    if (existing) {
      if (musicBrainzId && !existing.musicBrainzId) {
        await db
          .update(schema.artists)
          .set({ musicBrainzId })
          .where(eq(schema.artists.id, existing.id));
        existing.musicBrainzId = musicBrainzId;
        byMusicBrainzId.set(musicBrainzId, existing);
      }
      ids.push(existing.id);
      continue;
    }

    const id = randomUUID();
    await db.insert(schema.artists).values({ id, name, musicBrainzId });
    index({ id, name, musicBrainzId });
    if (__DEV__)
      console.info('[MusicLibrary] Created artist', {
        id,
        name,
        musicBrainzId,
      });
    ids.push(id);
  }

  return ids;
}

/**
 * Merges artist rows whose names differ only by case, compatibility form or
 * whitespace. A row that carries a MusicBrainz id absorbs the unnamed copies;
 * a group with conflicting ids is left alone. Existing release links move to
 * the surviving artist so albums stay attached.
 */
export async function mergeDuplicateArtists(
  db: LibraryDatabase,
): Promise<void> {
  const rows: ArtistRow[] = await db
    .select({
      id: schema.artists.id,
      name: schema.artists.name,
      musicBrainzId: schema.artists.musicBrainzId,
    })
    .from(schema.artists);
  const groups = new Map<string, ArtistRow[]>();
  for (const row of rows) {
    const key = artistMatchKey(row.name);
    const bucket = groups.get(key);
    if (bucket) bucket.push(row);
    else groups.set(key, [row]);
  }

  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const ids = new Set(
      group
        .map(row => row.musicBrainzId)
        .filter((id): id is string => Boolean(id)),
    );
    if (ids.size > 1) continue;

    const survivor = group.find(row => row.musicBrainzId) ?? group[0];
    for (const duplicate of group) {
      if (duplicate.id === survivor.id) continue;

      const links = await db
        .select({
          releaseId: schema.releaseArtists.releaseId,
          role: schema.releaseArtists.role,
        })
        .from(schema.releaseArtists)
        .where(eq(schema.releaseArtists.artistId, duplicate.id));
      for (const link of links) {
        await db
          .insert(schema.releaseArtists)
          .values({
            releaseId: link.releaseId,
            artistId: survivor.id,
            role: link.role,
          })
          .onConflictDoNothing();
      }
      await db
        .delete(schema.releaseArtists)
        .where(eq(schema.releaseArtists.artistId, duplicate.id));
      await db
        .delete(schema.artists)
        .where(eq(schema.artists.id, duplicate.id));
      if (__DEV__)
        console.info('[MusicLibrary] Merged duplicate artist', {
          duplicate: duplicate.name,
          survivor: survivor.name,
        });
    }
  }
}

/**
 * Returns the id of the playlist with this title, creating it when absent.
 * The title is the playlist's identity here, so asking for an existing one
 * returns it rather than creating a duplicate.
 */
export async function createPlaylist(
  db: LibraryDatabase,
  title: string,
): Promise<{ status: 'created'; id: string } | { status: 'duplicate' }> {
  const normalizedTitle = title.trim().toLocaleLowerCase();
  const existing = (
    await db
      .select({ id: schema.playlists.id, title: schema.playlists.title })
      .from(schema.playlists)
  ).find(
    playlist => playlist.title.trim().toLocaleLowerCase() === normalizedTitle,
  );
  if (existing) return { status: 'duplicate' };

  const id = randomUUID();
  await db.insert(schema.playlists).values({ id, title: title.trim() });
  if (__DEV__)
    console.info('[MusicLibrary] Created playlist', {
      id,
      title,
    });
  return { status: 'created', id };
}

/**
 * Copies a playlist into a new independent playlist. The copy gets the same
 * songs in the same order and the same cover, but is always a normal playlist,
 * never Favorites.
 */
export async function duplicatePlaylist(
  db: LibraryDatabase,
  sourceId: string,
  title: string,
): Promise<
  | { status: 'created'; id: string }
  | { status: 'duplicate' }
  | { status: 'missing' }
> {
  const normalizedTitle = title.trim().toLocaleLowerCase();
  const existing = (
    await db
      .select({ id: schema.playlists.id, title: schema.playlists.title })
      .from(schema.playlists)
  ).find(
    playlist => playlist.title.trim().toLocaleLowerCase() === normalizedTitle,
  );
  if (existing) return { status: 'duplicate' };

  const source = (
    await db
      .select({
        coverIcon: schema.playlists.coverIcon,
        coverColor: schema.playlists.coverColor,
        coverSongId: schema.playlists.coverSongId,
      })
      .from(schema.playlists)
      .where(eq(schema.playlists.id, sourceId))
  )[0];
  if (!source) return { status: 'missing' };

  const id = randomUUID();
  const trimmedTitle = title.trim();
  // The expo-sqlite driver is synchronous inside transactions.
  db.transaction(tx => {
    const songs = tx
      .select({
        songId: schema.songPlaylists.songId,
        position: schema.songPlaylists.position,
      })
      .from(schema.songPlaylists)
      .where(eq(schema.songPlaylists.playlistId, sourceId))
      .orderBy(schema.songPlaylists.position, sql`rowid`)
      .all();
    const copiedSongIds = new Set(songs.map(song => song.songId));
    tx.insert(schema.playlists)
      .values({
        id,
        title: trimmedTitle,
        coverIcon: source.coverIcon,
        coverColor: source.coverColor,
        coverSongId:
          source.coverSongId && copiedSongIds.has(source.coverSongId)
            ? source.coverSongId
            : null,
      })
      .run();
    if (songs.length > 0) {
      tx.insert(schema.songPlaylists)
        .values(
          songs.map(song => ({
            songId: song.songId,
            playlistId: id,
            position: song.position,
          })),
        )
        .run();
    }
  });

  return { status: 'created', id };
}

/**
 * Adds several songs to the end of a playlist in the given order. Songs that
 * are already in the playlist are skipped.
 *
 * @returns how many associations were inserted.
 */
export async function addSongsToPlaylist(
  db: LibraryDatabase,
  songIds: readonly string[],
  playlistId: string,
): Promise<number> {
  if (songIds.length === 0) return 0;

  const nextPosition = (
    await db
      .select({
        value: sql<number>`coalesce(max(${schema.songPlaylists.position}), -1) + 1`,
      })
      .from(schema.songPlaylists)
      .where(eq(schema.songPlaylists.playlistId, playlistId))
  )[0]?.value;
  const start = nextPosition ?? 0;

  const inserted = await db
    .insert(schema.songPlaylists)
    .values(
      songIds.map((songId, index) => ({
        songId,
        playlistId,
        position: start + index,
        addedAt: Date.now(),
      })),
    )
    .onConflictDoNothing()
    .returning({ songId: schema.songPlaylists.songId });

  return inserted.length;
}

/**
 * Associates a song with a playlist. Re-adding is a no-op: the join table's
 * composite primary key makes the insert idempotent, so the code does not check
 * for existence.
 *
 * @returns `true` when the association is inserted, `false` when the song is
 * already in the playlist.
 */
export async function addSongToPlaylist(
  db: LibraryDatabase,
  songId: string,
  playlistId: string,
  addedAt = Date.now(),
): Promise<boolean> {
  const nextPosition = (
    await db
      .select({
        value: sql<number>`coalesce(max(${schema.songPlaylists.position}), -1) + 1`,
      })
      .from(schema.songPlaylists)
      .where(eq(schema.songPlaylists.playlistId, playlistId))
  )[0]?.value;

  const inserted = await db
    .insert(schema.songPlaylists)
    .values({ songId, playlistId, position: nextPosition ?? 0, addedAt })
    .onConflictDoNothing()
    .returning({ songId: schema.songPlaylists.songId });

  return inserted.length > 0;
}

/**
 * Persists a new order for a playlist's songs. Positions are rewritten as
 * consecutive indexes so later appends stay at the end.
 */
export async function reorderPlaylistSongs(
  db: LibraryDatabase,
  playlistId: string,
  songIds: readonly string[],
): Promise<void> {
  for (const [position, songId] of songIds.entries()) {
    await db
      .update(schema.songPlaylists)
      .set({ position })
      .where(
        and(
          eq(schema.songPlaylists.playlistId, playlistId),
          eq(schema.songPlaylists.songId, songId),
        ),
      );
  }
}

export async function setPlaylistPinned(
  db: LibraryDatabase,
  playlistId: string,
  pinned: boolean,
): Promise<boolean> {
  const updated = await db
    .update(schema.playlists)
    .set({ pinned: pinned ? 1 : 0 })
    .where(eq(schema.playlists.id, playlistId))
    .returning({ id: schema.playlists.id });
  return updated.length > 0;
}

/**
 * Renames a playlist. Titles are the playlist's identity in the UI, so another
 * playlist using the title blocks the rename.
 *
 * @returns `'renamed'` on success, `'duplicate'` when another playlist has the
 * title, or `'missing'` when the id is unknown.
 */
export async function renamePlaylist(
  db: LibraryDatabase,
  playlistId: string,
  title: string,
): Promise<'renamed' | 'duplicate' | 'missing'> {
  const normalizedTitle = title.trim().toLocaleLowerCase();
  const duplicate = (
    await db
      .select({ id: schema.playlists.id, title: schema.playlists.title })
      .from(schema.playlists)
  ).find(
    playlist =>
      playlist.id !== playlistId &&
      playlist.title.trim().toLocaleLowerCase() === normalizedTitle,
  );
  if (duplicate) return 'duplicate';

  const updated = await db
    .update(schema.playlists)
    .set({ title: title.trim() })
    .where(eq(schema.playlists.id, playlistId))
    .returning({ id: schema.playlists.id });

  return updated.length > 0 ? 'renamed' : 'missing';
}

/**
 * Deletes a playlist unless it is the built-in Favorites playlist. The
 * schema's ON DELETE CASCADE removes its `song_playlists` rows, and that
 * cascade is active because the app enables `PRAGMA foreign_keys` on its
 * connection.
 *
 * @returns `true` when a playlist is deleted, `false` when it is unknown or
 * protected.
 */
export async function deletePlaylist(
  db: LibraryDatabase,
  playlistId: string,
): Promise<boolean> {
  const deleted = await db
    .delete(schema.playlists)
    .where(
      and(
        eq(schema.playlists.id, playlistId),
        eq(schema.playlists.isFavorites, 0),
      ),
    )
    .returning({ id: schema.playlists.id });

  return deleted.length > 0;
}

/**
 * Sets or clears a playlist's custom cover preset. When `coverSongId` is
 * given, it also sets which song's artwork supplies the automatic cover.
 *
 * @returns `true` when the playlist exists and was updated.
 */
export async function updatePlaylistCover(
  db: LibraryDatabase,
  playlistId: string,
  cover: { icon: string; color: string } | null,
  coverSongId?: string | null,
): Promise<boolean> {
  const updated = await db
    .update(schema.playlists)
    .set({
      coverIcon: cover?.icon ?? null,
      coverColor: cover?.color ?? null,
      ...(coverSongId !== undefined ? { coverSongId } : {}),
    })
    .where(eq(schema.playlists.id, playlistId))
    .returning({ id: schema.playlists.id });

  return updated.length > 0;
}

/**
 * Makes a song's artwork the playlist cover and clears any custom preset so
 * the artwork is visible. Pass `null` to return to the first song's artwork.
 *
 * @returns `true` when a playlist was updated; a song that is not in the
 * playlist is rejected.
 */
export async function setPlaylistCoverSong(
  db: LibraryDatabase,
  playlistId: string,
  songId: string | null,
): Promise<boolean> {
  if (songId !== null) {
    const member = (
      await db
        .select({ songId: schema.songPlaylists.songId })
        .from(schema.songPlaylists)
        .where(
          and(
            eq(schema.songPlaylists.playlistId, playlistId),
            eq(schema.songPlaylists.songId, songId),
          ),
        )
    )[0];
    if (!member) return false;
  }

  const current = (
    await db
      .select({
        isFavorites: schema.playlists.isFavorites,
        coverIcon: schema.playlists.coverIcon,
        coverColor: schema.playlists.coverColor,
      })
      .from(schema.playlists)
      .where(eq(schema.playlists.id, playlistId))
  )[0];
  const cover =
    current?.isFavorites === 1
      ? artworkModeCover(
          chosenFavoritesCover(current.coverIcon, current.coverColor),
        )
      : null;

  const updated = await db
    .update(schema.playlists)
    .set({
      coverSongId: songId,
      coverIcon: cover?.icon ?? null,
      coverColor: cover?.color ?? null,
    })
    .where(eq(schema.playlists.id, playlistId))
    .returning({ id: schema.playlists.id });

  return updated.length > 0;
}

/**
 * Removes a song from a playlist. The song itself stays in the library, and
 * playback continues, because the active queue is independent of the playlist.
 *
 * @returns `true` when the row is removed, `false` when it is absent.
 */
export async function removeSongFromPlaylist(
  db: LibraryDatabase,
  songId: string,
  playlistId: string,
): Promise<boolean> {
  const removed = await db
    .delete(schema.songPlaylists)
    .where(
      and(
        eq(schema.songPlaylists.songId, songId),
        eq(schema.songPlaylists.playlistId, playlistId),
      ),
    )
    .returning({ songId: schema.songPlaylists.songId });

  if (removed.length > 0) {
    await db
      .update(schema.playlists)
      .set({ coverSongId: null })
      .where(
        and(
          eq(schema.playlists.id, playlistId),
          eq(schema.playlists.coverSongId, songId),
          // Favorites keeps it: the icon shows until the song is favorited again.
          eq(schema.playlists.isFavorites, 0),
        ),
      );
  }

  return removed.length > 0;
}

/**
 * Reads the whole library snapshot. Callers own publishing it to React state, so a
 * superseded scan can discard the result without touching the UI.
 */
export async function readLibrary(
  db: LibraryDatabase,
  source: string,
): Promise<{
  songs: Song[];
  artists: Artist[];
  releases: ReleaseSummary[];
}> {
  const [songRows, artistRows, releaseRows] = await Promise.all([
    db
      .select({
        id: schema.songs.id,
        title: schema.songs.title,
        uri: schema.songs.uri,
        size: schema.songs.size,
        duration: schema.songs.duration,
        playCount: schema.songs.playCount,
        lastPlayedAt: schema.songs.lastPlayedAt,
        trackNumber: schema.songs.trackNumber,
        discNumber: schema.songs.discNumber,
        identityKey: schema.songs.identityKey,
        genres: schema.songs.genres,
        metadataRevision: schema.songs.metadataRevision,
        fileName: schema.songs.fileName,
        tagTitle: schema.songs.tagTitle,
        artistSource: schema.songs.artistSource,
        codec: schema.songs.codec,
        bitrate: schema.songs.bitrate,
        sampleRate: schema.songs.sampleRate,
        bitDepth: schema.songs.bitDepth,
        releaseId: schema.songs.releaseId,
        lastModified: schema.songs.lastModified,
        musicBrainzRecordingId: schema.songs.musicBrainzRecordingId,
        musicBrainzTrackId: schema.songs.musicBrainzTrackId,
        artistId: schema.releaseArtists.artistId,
      })
      .from(schema.songs)
      .leftJoin(
        schema.releaseArtists,
        eq(schema.songs.releaseId, schema.releaseArtists.releaseId),
      ),
    db
      .select({
        id: schema.artists.id,
        name: schema.artists.name,
        musicBrainzId: schema.artists.musicBrainzId,
        releaseId: schema.releaseArtists.releaseId,
      })
      .from(schema.artists)
      .leftJoin(
        schema.releaseArtists,
        eq(schema.artists.id, schema.releaseArtists.artistId),
      ),
    db
      .select({
        id: schema.releases.id,
        title: schema.releases.title,
        artworkUri: schema.releases.artworkUri,
        releaseYear: schema.releases.releaseYear,
        musicBrainzId: schema.releases.musicBrainzId,
        type: schema.releases.type,
      })
      .from(schema.releases),
  ]);

  const songsById = new Map<string, Song>();
  for (const row of songRows) {
    let song = songsById.get(row.id);
    if (!song) {
      song = {
        id: row.id,
        title: row.title,
        uri: row.uri,
        size: row.size,
        duration: row.duration,
        playCount: 0,
        skipCount: 0,
        lastPlayedAt: null,
        trackNumber: row.trackNumber,
        discNumber: row.discNumber,
        identityKey: row.identityKey ?? '',
        genres: row.genres,
        metadataRevision: row.metadataRevision,
        fileName: row.fileName,
        tagTitle: row.tagTitle,
        artistSource: row.artistSource,
        codec: row.codec,
        bitrate: row.bitrate,
        sampleRate: row.sampleRate,
        bitDepth: row.bitDepth,
        releaseId: row.releaseId,
        lastModified: row.lastModified,
        musicBrainzRecordingId: row.musicBrainzRecordingId,
        musicBrainzTrackId: row.musicBrainzTrackId,
        artistIds: [],
      };
      songsById.set(song.id, song);
    }
    if (row.artistId && !song.artistIds.includes(row.artistId)) {
      song.artistIds.push(row.artistId);
    }
  }

  const artistsById = new Map<string, Artist>();
  for (const row of artistRows) {
    let artist = artistsById.get(row.id);
    if (!artist) {
      artist = {
        id: row.id,
        name: row.name,
        musicBrainzId: row.musicBrainzId,
        releaseIds: [],
      };
      artistsById.set(artist.id, artist);
    }
    if (row.releaseId && !artist.releaseIds.includes(row.releaseId)) {
      artist.releaseIds.push(row.releaseId);
    }
  }

  const releaseTitleById = new Map(
    releaseRows.map(release => [release.id, release.title]),
  );
  let statsByKey = new Map<
    string,
    ReturnType<typeof getAllSongStats> extends Map<string, infer V> ? V : never
  >();
  try {
    statsByKey = getAllSongStats();
  } catch (error) {
    console.warn('[MusicLibrary] Could not read listening stats', error);
  }

  const songs = [...songsById.values()];
  for (const song of songs) {
    if (!song.identityKey) {
      song.identityKey = trackBaseKey({
        artists: song.artistIds
          .map(artistId => artistsById.get(artistId)?.name ?? '')
          .filter(Boolean),
        title: song.title,
        album: releaseTitleById.get(song.releaseId) ?? null,
        trackNumber: normalizeTrackNumber(song.trackNumber),
        discNumber: normalizeDiscNumber(song.discNumber),
      });
    }
    const stats = statsByKey.get(song.identityKey);
    song.playCount = stats?.playCount ?? 0;
    song.skipCount = stats?.skipCount ?? 0;
    song.lastPlayedAt = stats?.lastPlayedAt ?? null;
  }

  const artists = [...artistsById.values()].sort((a, b) =>
    nameCollator.compare(a.name, b.name),
  );
  if (__DEV__)
    console.info('[MusicLibrary] Read songs and artists from database', {
      source,
      songCount: songs.length,
      artistCount: artists.length,
      releaseCount: releaseRows.length,
    });

  return { songs, artists, releases: releaseRows };
}

/** Fills identity keys for rows indexed before the column existed. */
export async function backfillSongIdentityKeys(
  db: LibraryDatabase,
): Promise<void> {
  const [songRows, links, releaseRows] = await Promise.all([
    db
      .select({
        id: schema.songs.id,
        title: schema.songs.title,
        releaseId: schema.songs.releaseId,
        trackNumber: schema.songs.trackNumber,
        discNumber: schema.songs.discNumber,
      })
      .from(schema.songs)
      .where(isNull(schema.songs.identityKey)),
    db
      .select({
        releaseId: schema.releaseArtists.releaseId,
        name: schema.artists.name,
      })
      .from(schema.releaseArtists)
      .innerJoin(
        schema.artists,
        eq(schema.releaseArtists.artistId, schema.artists.id),
      ),
    db
      .select({ id: schema.releases.id, title: schema.releases.title })
      .from(schema.releases),
  ]);
  if (songRows.length === 0) return;

  const artistNamesByRelease = new Map<string, string[]>();
  for (const link of links) {
    const names = artistNamesByRelease.get(link.releaseId) ?? [];
    names.push(link.name);
    artistNamesByRelease.set(link.releaseId, names);
  }
  const releaseTitleById = new Map(
    releaseRows.map(release => [release.id, release.title]),
  );

  for (const song of songRows) {
    const identityKey = trackBaseKey({
      artists: artistNamesByRelease.get(song.releaseId) ?? ['Unknown Artist'],
      title: song.title,
      album: releaseTitleById.get(song.releaseId) ?? null,
      trackNumber: normalizeTrackNumber(song.trackNumber),
      discNumber: normalizeDiscNumber(song.discNumber),
    });
    await db
      .update(schema.songs)
      .set({ identityKey })
      .where(eq(schema.songs.id, song.id));
  }
}

/**
 * Legacy playback-start counters are not recovered. Clear them once the
 * private store is available so backups do not retain listening history.
 */
export async function clearLegacyListeningStats(
  db: LibraryDatabase,
): Promise<void> {
  await backfillSongIdentityKeys(db);
  await db
    .update(schema.songs)
    .set({ playCount: 0, lastPlayedAt: null })
    .where(
      or(
        sql`${schema.songs.playCount} != 0`,
        sql`${schema.songs.lastPlayedAt} IS NOT NULL`,
      ),
    );
}

export async function getFavoritesPlaylistId(
  db: LibraryDatabase,
): Promise<string | null> {
  const row = (
    await db
      .select({ id: schema.playlists.id })
      .from(schema.playlists)
      .where(eq(schema.playlists.isFavorites, 1))
      .limit(1)
  )[0];
  return row?.id ?? null;
}

/** Size, mtime and tag revision of every indexed file, keyed by URI. */
export async function readIndexedFiles(db: LibraryDatabase): Promise<
  Map<
    string,
    {
      size: number;
      lastModified: number | null;
      metadataRevision: number | null;
    }
  >
> {
  const rows = await db
    .select({
      uri: schema.songs.uri,
      size: schema.songs.size,
      lastModified: schema.songs.lastModified,
      metadataRevision: schema.songs.metadataRevision,
    })
    .from(schema.songs);

  return new Map(
    rows.map(row => [
      row.uri,
      {
        size: row.size,
        lastModified: row.lastModified,
        metadataRevision: row.metadataRevision,
      },
    ]),
  );
}

/** Cover file URIs still referenced by a release, so the rest can be deleted. */
export async function readReferencedArtworkUris(
  db: LibraryDatabase,
): Promise<Set<string>> {
  const rows = await db
    .select({ artworkUri: schema.releases.artworkUri })
    .from(schema.releases);

  return new Set(
    rows.map(row => row.artworkUri).filter((uri): uri is string => !!uri),
  );
}

/** Deletes the songs at `uris` and returns the titles it removed. */
export async function deleteSongsByUris(
  db: LibraryDatabase,
  uris: string[],
): Promise<string[]> {
  if (uris.length === 0) return [];

  const rows = await db
    .select({ title: schema.songs.title })
    .from(schema.songs)
    .where(inArray(schema.songs.uri, uris));
  if (rows.length === 0) return [];

  await db.delete(schema.songs).where(inArray(schema.songs.uri, uris));
  return rows.map(row => row.title);
}

export async function deleteSongsByUriPrefix(
  db: LibraryDatabase,
  prefix: string,
): Promise<void> {
  await db.delete(schema.songs).where(like(schema.songs.uri, `${prefix}%`));
}

/** Deletes up to `limit` songs and returns the titles it removed. */
export async function deleteSongsBatch(
  db: LibraryDatabase,
  limit: number,
): Promise<string[]> {
  const rows = await db
    .select({ id: schema.songs.id, title: schema.songs.title })
    .from(schema.songs)
    .limit(limit);
  if (rows.length === 0) return [];

  await db.delete(schema.songs).where(
    inArray(
      schema.songs.id,
      rows.map(row => row.id),
    ),
  );
  return rows.map(row => row.title);
}

/**
 * Drops releases and artists left without songs. Written explicitly instead of
 * relying on the schema's cascades, which SQLite ignores unless
 * `PRAGMA foreign_keys = ON` is set on the connection.
 */
export async function purgeOrphanedRows(db: LibraryDatabase): Promise<void> {
  await db
    .delete(schema.releaseArtists)
    .where(
      notInArray(
        schema.releaseArtists.releaseId,
        db.select({ id: schema.songs.releaseId }).from(schema.songs),
      ),
    );
  await db
    .delete(schema.releases)
    .where(
      notInArray(
        schema.releases.id,
        db.select({ id: schema.songs.releaseId }).from(schema.songs),
      ),
    );
  await db
    .delete(schema.artists)
    .where(
      notInArray(
        schema.artists.id,
        db
          .select({ id: schema.releaseArtists.artistId })
          .from(schema.releaseArtists),
      ),
    );
}
