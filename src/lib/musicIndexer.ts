import {
  type LibraryDatabase,
  addSongToPlaylist,
  findOrCreateArtists,
  findOrCreateRelease,
  getFavoritesPlaylistId,
  purgeOrphanedRows,
} from '@/db/library';
import {
  deleteFavoriteArchiveEntry,
  readFavoriteArchiveEntries,
} from '@/db/privateDb';
import { getPrivateDatabase, isPrivateStorageAvailable } from '@/db/privateDb';
import * as schema from '@/db/schema';
import {
  type TrackIdentity,
  buildTrackIdentity,
  findUniqueArchiveMatch,
  normalizeDiscNumber,
  normalizeTrackNumber,
} from '@/lib/trackIdentity';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'expo-crypto';
import { File } from 'expo-file-system';
import { parseFromTokenizer } from 'music-metadata';
import { fromBlob } from 'strtok3';
import {
  readAudioProperties,
  readAudioTags as readNativeAudioTags,
} from '../../modules/audio-tags';
import { AudioFileBlob } from './audioFileBlob';
import { codecName } from './audioQuality';
import { serializeGenres } from './genres';
import { moveListeningKey } from './identityRepair';
import {
  artworkReleaseKey,
  firstTagValue,
  releaseTypeFromTags,
  tagValues,
  titleFromFilename,
} from './musicMetadata';
import { storeArtwork } from './musicScan';
import {
  artistSource,
  resolveNames,
  uploadDate,
  videoSite,
  videoSiteFromName,
} from './songNames';

/** Bump to force a resumable re-read of all files with the current tag reader. */
export const CURRENT_METADATA_REVISION = 4;

/** Tag values the row builder needs, whichever parser produced them. */
type AudioTags = {
  title: string | null;
  album: string | null;
  albumArtists: string[];
  artists: string[];
  trackNumber: number | null;
  discNumber: number | null;
  genres: string[];
  duration: number | null;
  releaseTypes: string[];
  releaseYear: number | null;
  musicBrainzAlbumId: string | null;
  musicBrainzReleaseGroupId: string | null;
  musicBrainzRecordingId: string | null;
  musicBrainzTrackId: string | null;
  musicBrainzArtistIds: (string | null)[];
  musicBrainzAlbumArtistIds: (string | null)[];
  artworkUri: string | null;
  /** Comment and URL tags, to tell where a download came from. */
  urls: string[];
  date: string | null;
  audio: AudioStream;
};

type AudioStream = {
  codec: string | null;
  bitrate: number | null;
  sampleRate: number | null;
  bitDepth: number | null;
};

/**
 * Metadata for one audio file. Produced by the native SAF walker or the JS
 * fallback; only the fallback tag parser needs to open a `File`.
 */
export type LibraryAudioFile = {
  uri: string;
  name: string;
  size: number;
  lastModified: number | null;
};

/** Tags plus what the stream itself says, which no tag parser covers fully. */
async function readTags(file: LibraryAudioFile): Promise<AudioTags> {
  const [tags, stream] = await Promise.all([
    readFileTags(file),
    readAudioProperties(file.uri),
  ]);
  const duration =
    tags.duration ??
    (stream && stream.durationSeconds > 0
      ? Math.round(stream.durationSeconds)
      : null);
  return {
    ...tags,
    duration,
    audio: {
      codec: codecName(stream?.mimeType) ?? tags.audio.codec,
      // Measured over the whole file, which is what a stream reports least.
      bitrate:
        stream?.bitrate ||
        (duration ? Math.round((file.size * 8) / duration) : null),
      sampleRate: stream?.sampleRate || tags.audio.sampleRate,
      bitDepth: stream?.bitsPerSample || tags.audio.bitDepth,
    },
  };
}

/** Runs the native reader first. Formats it does not cover use `music-metadata`. */
async function readFileTags(file: LibraryAudioFile): Promise<AudioTags> {
  const native = await readNativeAudioTags(file.uri);
  // Older dev clients may not report genres yet; use the JS parser until rebuilt.
  if (native && Array.isArray(native.genres)) {
    return {
      title: native.title || null,
      album: native.album || null,
      albumArtists: native.albumArtists,
      artists: native.artists,
      trackNumber: native.trackNumber || null,
      discNumber: native.discNumber || null,
      genres: native.genres,
      duration:
        native.durationSeconds > 0 ? Math.round(native.durationSeconds) : null,
      releaseTypes: native.releaseType,
      releaseYear: native.releaseYear > 0 ? native.releaseYear : null,
      musicBrainzAlbumId: native.musicBrainzAlbumId || null,
      musicBrainzReleaseGroupId: native.musicBrainzReleaseGroupId || null,
      musicBrainzRecordingId: native.musicBrainzRecordingId || null,
      musicBrainzTrackId: native.musicBrainzTrackId || null,
      musicBrainzArtistIds: native.musicBrainzArtistIds,
      musicBrainzAlbumArtistIds: native.musicBrainzAlbumArtistIds,
      artworkUri: native.artworkUri || null,
      urls: native.urls ?? [],
      date: native.date || null,
      audio: {
        codec: codecName(native.codec),
        bitrate: null,
        sampleRate: native.sampleRate || null,
        bitDepth: native.bitsPerSample || null,
      },
    };
  }

  return readTagsWithMusicMetadata(file);
}

/** The original JS parser, used where the native reader has no format support. */
async function readTagsWithMusicMetadata(
  file: LibraryAudioFile,
): Promise<AudioTags> {
  const tokenizer = fromBlob(
    new AudioFileBlob(new File(file.uri), file.size) as unknown as Blob,
    {
      fileInfo: { path: file.name, size: file.size },
    },
  );
  let metadata;
  try {
    metadata = await parseFromTokenizer(tokenizer);
  } finally {
    await tokenizer.close();
  }

  const tags = metadata.common;
  const rawDuration = metadata.format.duration;
  const releaseTypes = tagValues(tags.releasetype);
  const rawYear =
    tags.year ?? (tags.date ? Number(tags.date.slice(0, 4)) : undefined);
  const releaseYear =
    typeof rawYear === 'number' && Number.isInteger(rawYear) && rawYear > 0
      ? rawYear
      : null;
  const musicBrainzAlbumId = firstTagValue(tags.musicbrainz_albumid);
  const artworkKey = artworkReleaseKey({
    albumId: musicBrainzAlbumId,
    title: tags.album?.trim() || 'Unknown Album',
    type: releaseTypeFromTags(releaseTypes),
  });

  return {
    title: tags.title?.trim() || null,
    album: tags.album?.trim() || null,
    albumArtists: tagValues(tags.albumartists ?? tags.albumartist),
    artists: tagValues(tags.artists ?? tags.artist),
    trackNumber: tags.track?.no ?? null,
    discNumber: tags.disk?.no ?? null,
    genres: tagValues(tags.genre),
    duration:
      typeof rawDuration === 'number' && Number.isFinite(rawDuration)
        ? Math.round(rawDuration)
        : null,
    releaseTypes,
    releaseYear,
    musicBrainzAlbumId,
    musicBrainzReleaseGroupId: firstTagValue(tags.musicbrainz_releasegroupid),
    musicBrainzRecordingId: firstTagValue(tags.musicbrainz_recordingid),
    musicBrainzTrackId: firstTagValue(tags.musicbrainz_trackid),
    musicBrainzArtistIds: tagValues(tags.musicbrainz_artistid),
    musicBrainzAlbumArtistIds: tagValues(tags.musicbrainz_albumartistid),
    artworkUri: await storeArtwork(tags.picture?.[0], artworkKey),
    urls: [
      ...(tags.comment ?? []).map(comment => comment.text ?? ''),
      ...Object.values(metadata.native)
        .flat()
        .filter(tag => /(^|:)(purl|woaf|woas)$/i.test(tag.id))
        .map(tag => String(tag.value)),
    ],
    date: tags.date ?? null,
    audio: {
      codec: codecName(metadata.format.codec),
      bitrate: null,
      sampleRate: metadata.format.sampleRate ?? null,
      bitDepth: metadata.format.bitsPerSample ?? null,
    },
  };
}

/**
 * Reads the tags of one audio file and upserts its release, artists and song rows.
 * Returns the song title so callers can report progress. Throws when the file
 * cannot be parsed or written. Callers keep scanning.
 */
export async function indexAudioFile(
  db: LibraryDatabase,
  file: LibraryAudioFile,
): Promise<string> {
  return writeAudioFile(db, file, await readTags(file));
}

async function writeAudioFile(
  db: LibraryDatabase,
  file: LibraryAudioFile,
  tags: AudioTags,
): Promise<string> {
  const site = videoSite(tags.urls);
  const source = artistSource(tags, site);
  const decision = (
    await db
      .select()
      .from(schema.songNames)
      .where(eq(schema.songNames.uri, file.uri))
      .limit(1)
  )[0];
  const accepted = decision?.status === 'accepted' ? decision : null;
  const resolved = resolveNames(tags, file.name, source, accepted);
  const { title } = resolved;

  const albumArtistNames = resolved.albumArtists;
  const tagArtistNames = albumArtistNames.length
    ? albumArtistNames
    : resolved.artists;
  const names = tagArtistNames.length ? tagArtistNames : ['Unknown Artist'];
  const rawArtistIds =
    accepted && source !== 'tag'
      ? [accepted.artistMusicBrainzId]
      : albumArtistNames.length
        ? tags.musicBrainzAlbumArtistIds
        : tags.musicBrainzArtistIds;
  const artistMusicBrainzIds =
    rawArtistIds.length === names.length
      ? rawArtistIds
      : names.length === 1
        ? [rawArtistIds[0] ?? null]
        : [];

  const artistIds = await findOrCreateArtists(db, names, artistMusicBrainzIds);
  // An applied name fills in what an untagged file lacks.
  const added = accepted && source !== 'tag' && !tags.album ? accepted : null;
  const albumTitle = tags.album || added?.album || 'Unknown Album';
  const releaseId = await findOrCreateRelease(db, {
    title: albumTitle,
    type: releaseTypeFromTags(
      added?.albumType ? [added.albumType] : tags.releaseTypes,
    ),
    musicBrainzId: tags.musicBrainzAlbumId,
    musicBrainzReleaseGroupId:
      tags.musicBrainzReleaseGroupId ??
      added?.releaseGroupMusicBrainzId ??
      null,
    artworkUri: tags.artworkUri || added?.artworkUri || null,
    releaseYear: tags.releaseYear,
    artistIds: tags.album || tags.musicBrainzAlbumId ? undefined : artistIds,
  });

  const marker = site ?? videoSiteFromName(file.name);
  if (marker) {
    await db
      .insert(schema.songOrigin)
      .values({
        uri: file.uri,
        originalTitle: tags.title || titleFromFilename(file.name),
        // With an album, the artist tag is music data and not the uploader.
        channel: site && !tags.album ? (tags.artists[0] ?? null) : null,
        uploadDate: site ? uploadDate(tags.date) : null,
        site: marker,
      })
      .onConflictDoNothing();
  }

  for (const artistId of artistIds) {
    await db
      .insert(schema.releaseArtists)
      .values({
        releaseId,
        artistId,
        role: albumArtistNames.length ? 'albumArtist' : 'artist',
      })
      .onConflictDoNothing();
  }

  const musicBrainzRecordingId = tags.musicBrainzRecordingId;
  const musicBrainzTrackId = tags.musicBrainzTrackId;
  const trackNumber = tags.trackNumber;
  const discNumber = tags.discNumber;
  const identity = buildTrackIdentity({
    uri: file.uri,
    artists: names,
    title,
    album: albumTitle,
    durationSeconds: tags.duration,
    trackNumber,
    discNumber,
  });
  // A song row belongs to one file. The same recording can exist on several
  // releases (album, compilation, duplicate copies), so matching by recording
  // id moved the first album's row to whichever copy was scanned last.
  const existingSong = (
    await db
      .select({
        id: schema.songs.id,
        identityKey: schema.songs.identityKey,
      })
      .from(schema.songs)
      .where(eq(schema.songs.uri, file.uri))
      .limit(1)
  )[0];
  const songValues = {
    title,
    uri: file.uri,
    size: file.size,
    lastModified: file.lastModified,
    duration: tags.duration,
    trackNumber,
    discNumber,
    identityKey: identity.baseKey,
    genres: serializeGenres(tags.genres),
    metadataRevision: CURRENT_METADATA_REVISION,
    fileName: file.name,
    tagTitle: tags.title,
    artistSource: source,
    ...tags.audio,
    releaseId,
    musicBrainzRecordingId,
    musicBrainzTrackId,
  };

  if (existingSong) {
    await db
      .update(schema.songs)
      .set(songValues)
      .where(eq(schema.songs.id, existingSong.id));
    await keepPlays(db, existingSong.identityKey, identity.baseKey);
    return title;
  }

  const id = randomUUID();
  await db.insert(schema.songs).values({ id, ...songValues });
  await restoreFavoriteForNewSong(db, id, identity);
  if (__DEV__)
    console.info('[MusicLibrary] Created song', {
      id,
      title,
      releaseId,
      musicBrainzRecordingId,
      musicBrainzTrackId,
    });
  return title;
}

/** Moves plays to a song's new key unless another song still uses the old one. */
async function keepPlays(
  db: LibraryDatabase,
  from: string | null,
  to: string,
): Promise<void> {
  if (!from || from === to || !isPrivateStorageAvailable()) return;
  const shared = await db
    .select({ id: schema.songs.id })
    .from(schema.songs)
    .where(eq(schema.songs.identityKey, from))
    .limit(1);
  if (shared.length === 0) {
    moveListeningKey(getPrivateDatabase(), from, to, Date.now());
  }
}

/**
 * Restores a Favorites membership archived when the song's folder was removed.
 * Only a unique match restores; never queues ListenBrainz feedback or listens.
 */
async function restoreFavoriteForNewSong(
  db: LibraryDatabase,
  songId: string,
  identity: TrackIdentity,
): Promise<void> {
  const archiveEntries = readFavoriteArchiveEntries();
  if (archiveEntries.length === 0) return;

  const activeRows = await db
    .select({
      uri: schema.songs.uri,
      duration: schema.songs.duration,
      trackNumber: schema.songs.trackNumber,
      discNumber: schema.songs.discNumber,
      identityKey: schema.songs.identityKey,
    })
    .from(schema.songs)
    .where(eq(schema.songs.identityKey, identity.baseKey));
  const activeCandidates: TrackIdentity[] = activeRows.map(row => ({
    uri: row.uri,
    baseKey: row.identityKey ?? '',
    durationSeconds: row.duration,
    trackNumber: normalizeTrackNumber(row.trackNumber),
    discNumber: normalizeDiscNumber(row.discNumber),
  }));

  const match = findUniqueArchiveMatch(
    archiveEntries,
    identity,
    activeCandidates,
  );
  if (!match) return;

  const favoritesId = await getFavoritesPlaylistId(db);
  if (!favoritesId) return;
  await addSongToPlaylist(db, songId, favoritesId);
  deleteFavoriteArchiveEntry(match.id);
}

const TAG_READ_CONCURRENCY = 4;

type IndexedRead =
  | { file: LibraryAudioFile; tags: AudioTags }
  | { file: LibraryAudioFile; error: unknown };

/**
 * Indexes files with concurrent tag reads. Parsing runs on native IO threads in
 * parallel; completed results are written sequentially in short transactions so
 * one unreadable file does not abort the batch and the DB lock stays brief.
 */
export async function indexAudioFiles(
  db: LibraryDatabase,
  files: readonly LibraryAudioFile[],
  report: (title: string) => void,
): Promise<void> {
  if (files.length === 0) return;

  const concurrency = Math.min(TAG_READ_CONCURRENCY, files.length);
  const pending: IndexedRead[] = [];
  let completedReads = 0;
  let wakeWriter: (() => void) | null = null;

  const notifyWriter = () => {
    const wake = wakeWriter;
    if (!wake) return;
    wakeWriter = null;
    wake();
  };
  const pushResult = (result: IndexedRead) => {
    pending.push(result);
    completedReads += 1;
    notifyWriter();
  };

  let nextIndex = 0;
  const workers = Array.from({ length: concurrency }, async () => {
    while (nextIndex < files.length) {
      const file = files[nextIndex];
      nextIndex += 1;
      try {
        pushResult({ file, tags: await readTags(file) });
      } catch (error) {
        pushResult({ file, error });
      }
    }
  });

  const writer = async () => {
    while (completedReads < files.length || pending.length > 0) {
      if (pending.length === 0) {
        await new Promise<void>(resolve => {
          wakeWriter = resolve;
        });
        continue;
      }

      const batch = pending.splice(0);
      // Drizzle queries share the expo-sqlite connection, so they run inside this
      // transaction. Drizzle's own `transaction` type rejects async callbacks.
      await db.$client.withTransactionAsync(async () => {
        for (const result of batch) {
          if ('error' in result) {
            console.warn(
              `Could not index music file ${result.file.uri}:`,
              result.error,
            );
            continue;
          }
          try {
            report(titleFromFilename(result.file.name));
            report(await writeAudioFile(db, result.file, result.tags));
          } catch (error) {
            console.warn(
              `Could not index music file ${result.file.uri}:`,
              error,
            );
          }
        }
      });
    }
  };

  await Promise.all([writer(), ...workers]);
  // A renamed song leaves its old release and artist behind.
  await db.$client.withTransactionAsync(() => purgeOrphanedRows(db));
}
