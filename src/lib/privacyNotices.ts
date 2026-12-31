export const ARTIST_IMAGE_CONSENT_PARAGRAPHS = [
  'Zest Music will send artist names from your library to online services to fetch portraits.',
] as const;

export const DEEZER_CONSENT_PARAGRAPHS = [
  'Zest Music will send artist names to Deezer when Wikimedia has no portrait.',
] as const;

export const LISTENBRAINZ_CONSENT_PARAGRAPHS = [
  'Zest Music will send your existing listening history and Favorites to ListenBrainz, then new listens, favorite changes, and metadata lookups by artist and title. Listens and favorited tracks are public and may remain in published copies after deletion.',
] as const;

export const LRCLIB_CONSENT_PARAGRAPHS = [
  'Zest Music will send the title, artist, album and length of songs without synced lyrics to LRCLIB to download them. Your music files and the lyrics in them are not sent.',
] as const;

export const ENGLISH_TITLE_CONSENT_PARAGRAPHS = [
  'While translation is on, Zest Music will send artist and album names, or artist, album and recording IDs, to MusicBrainz to find translated names and the lyrics’ language.',
] as const;

export type PrivacyServiceNotice = {
  id: string;
  title: string;
  trigger: string;
  service: string;
  sent: string;
};

export const LISTENING_DATA_PRIVACY_TEXT =
  "Stored only on this device. Phone backups don't include it. To move it to a new phone, export a file.";

export const EXPORT_WARNING_PARAGRAPHS = [
  'The file shows your Favorites, what you played and when.',
  'It has no password, so anyone who gets it can read it. If you save it to a cloud folder, it may be uploaded.',
  'Delete it when you no longer need it.',
] as const;

export const PRIVACY_SERVICE_NOTICES: readonly PrivacyServiceNotice[] = [
  {
    id: 'artist-images',
    title: 'Artist images',
    trigger: 'Off until you turn it on.',
    service: 'MusicBrainz, Wikidata and Wikimedia',
    sent: 'Artist names and IDs, to find their pictures.',
  },
  {
    id: 'deezer',
    title: 'Deezer fallback',
    trigger: 'Off until you turn it on. Used when Wikimedia has no picture.',
    service: 'Deezer',
    sent: 'Artist names.',
  },
  {
    id: 'external-search',
    title: 'External search',
    trigger: 'When you open a search.',
    service: 'The app or browser you choose',
    sent: 'Your search words.',
  },
  {
    id: 'listenbrainz',
    title: 'ListenBrainz',
    trigger: 'Off until you connect an account.',
    service: 'ListenBrainz',
    sent: 'Songs you finish and your Favorites, including those from before you connected. Artist, title and song IDs, to match songs. Your username, to get your data and recommendations back.',
  },
  {
    id: 'lrclib',
    title: 'Synced lyrics',
    trigger: 'Off until you turn it on. Used for songs without synced lyrics.',
    service: 'LRCLIB',
    sent: 'Song title, artist, album and length. Not your files or lyrics.',
  },
  {
    id: 'find-it',
    title: 'Find it',
    trigger: 'When you tap Find it.',
    service: 'MusicBrainz and Bandcamp (in your browser)',
    sent: 'Album and artist names.',
  },
  {
    id: 'english-titles',
    title: 'English titles',
    trigger:
      'After you agree once. Used while translation is on, for songs you view.',
    service: 'MusicBrainz',
    sent: 'Artist and album names, or artist, album and recording IDs.',
  },
  {
    id: 'translation-models',
    title: 'Translation languages',
    trigger: 'When you tap Download.',
    service: 'Google Cloud Storage, where Mozilla keeps its models',
    sent: 'Which language pair you asked for. No titles or lyrics: they are translated on this phone.',
  },
];
