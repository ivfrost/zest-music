import {
  integer,
  primaryKey,
  sqliteTable,
  text,
} from 'drizzle-orm/sqlite-core';

export const artists = sqliteTable('artists', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  musicBrainzId: text('musicbrainz_id'),
});

export const releases = sqliteTable('releases', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  type: text('type', { enum: ['single', 'album', 'ep', 'unknown'] }).notNull(),
  artworkUri: text('artwork_uri'),
  // #RRGGBB of the cover, '' when it has none usable, null if not computed.
  artworkColor: text('artwork_color'),
  musicBrainzId: text('musicbrainz_id'),
  musicBrainzReleaseGroupId: text('musicbrainz_release_group_id'),
  releaseYear: integer('release_year'),
});

export const songs = sqliteTable('songs', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  uri: text('uri').notNull(),
  size: integer('size_bytes').notNull(),
  lastModified: integer('last_modified'),
  duration: integer('duration'),
  // Legacy playback-start counters. Discarded once the private DB is available
  // so listening history is never included in device backups.
  playCount: integer('play_count').notNull().default(0),
  lastPlayedAt: integer('last_played_at'),
  trackNumber: integer('track_number'),
  discNumber: integer('disc_number'),
  // Normalized metadata key used to relink stats and Favorites after removal.
  identityKey: text('identity_key'),
  // JSON array of normalized lowercase genres.
  genres: text('genres'),
  // Tag-reader schema revision; files below the current one are re-indexed.
  metadataRevision: integer('metadata_revision'),
  musicBrainzRecordingId: text('musicbrainz_recording_id'),
  musicBrainzTrackId: text('musicbrainz_track_id'),
  releaseId: text('release_id')
    .notNull()
    .references(() => releases.id, { onDelete: 'cascade' }),
});

export const playlists = sqliteTable('playlists', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  coverIcon: text('cover_icon'),
  coverColor: text('cover_color'),
  // Null means the first song supplies the automatic artwork.
  coverSongId: text('cover_song_id'),
  isFavorites: integer('is_favorites').notNull().default(0),
  pinned: integer('pinned').notNull().default(0),
});

export const releaseArtists = sqliteTable(
  'release_artists',
  {
    releaseId: text('release_id')
      .notNull()
      .references(() => releases.id, { onDelete: 'cascade' }),
    artistId: text('artist_id')
      .notNull()
      .references(() => artists.id, { onDelete: 'cascade' }),
    role: text('role'),
  },
  t => [primaryKey({ columns: [t.releaseId, t.artistId] })],
);

export const songPlaylists = sqliteTable(
  'song_playlists',
  {
    songId: text('song_id')
      .notNull()
      .references(() => songs.id, { onDelete: 'cascade' }),
    playlistId: text('playlist_id')
      .notNull()
      .references(() => playlists.id, { onDelete: 'cascade' }),
    position: integer('position').notNull().default(0),
    // When the song was added; an imported favorite keeps its original date.
    addedAt: integer('added_at'),
  },
  t => [primaryKey({ columns: [t.songId, t.playlistId] })],
);
