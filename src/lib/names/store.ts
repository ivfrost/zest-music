/** MusicBrainz answers about parsed names. Private database only. */
export const NAME_MATCH_SCHEMA = `
  CREATE TABLE IF NOT EXISTS name_matches (
    uri TEXT PRIMARY KEY NOT NULL,
    query TEXT NOT NULL,
    result TEXT,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS name_checks (
    uri TEXT PRIMARY KEY NOT NULL,
    input TEXT NOT NULL,
    result TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  );
`;
