export const ARTIST_IMAGE_CONSENT_PARAGRAPHS = [
  'Zest Music will send artist names and MusicBrainz artist IDs from your library to online services to fetch portraits.',
] as const;

export const DEEZER_CONSENT_PARAGRAPHS = [
  'Zest Music will send artist names to Deezer when Wikimedia has no portrait.',
] as const;

export const LISTENBRAINZ_CONSENT_PARAGRAPHS = [
  'Zest Music will send your existing listening history and Favorites to ListenBrainz, then new listens and favorite changes. Listens include artist, title, album, length, time, MusicBrainz IDs and the app version. It also looks up songs by artist and title, and uses your username to read your data and recommendations.',
  'Listens and favorited tracks are public and may remain in published copies after deletion.',
] as const;

export const LRCLIB_CONSENT_PARAGRAPHS = [
  'Zest Music will send the title, artist, album and length of songs without synced lyrics to LRCLIB to download them. Your music files and the lyrics in them are not sent.',
] as const;

export const ENGLISH_TITLE_CONSENT_PARAGRAPHS = [
  'While translation is on, Zest Music will send artist and album names, or artist, album and recording IDs, to MusicBrainz to find translated names and the lyrics’ language.',
  'For untagged songs it also sends the artist and title read from their file names, to find the right artist and album, now and then while the app is open and when you review them. For names you apply, it sends the release ID to the Cover Art Archive to download the cover.',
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
    trigger: 'When you tap a YouTube search.',
    service: 'YouTube, in the app or browser you choose',
    sent: 'What you typed, or the artist name and song title.',
  },
  {
    id: 'listenbrainz',
    title: 'ListenBrainz',
    trigger: 'Off until you connect an account.',
    service: 'ListenBrainz',
    sent: 'Songs you finish, your Favorites and later changes to them, including listens from before you connected. Listens carry artist, title, album, length, time, MusicBrainz IDs and the app version. Artist and title, to match songs. Your username and token, to get your data and recommendations back.',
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
    service: 'MusicBrainz, and Bandcamp in your browser',
    sent: 'MusicBrainz gets album, artist or song IDs. If you tap Search Bandcamp, it gets the artist name and the album or song title.',
  },
  {
    id: 'english-titles',
    title: 'MusicBrainz names',
    trigger:
      'After you agree once. Used while translation is on, for songs you view, and for untagged songs, now and then while the app is open.',
    service: 'MusicBrainz',
    sent: 'Artist and album names, or artist, album and recording IDs. For untagged songs, the artist and title read from the file name. For names you apply, a release ID to the Cover Art Archive.',
  },
  {
    id: 'translation-models',
    title: 'Translation languages',
    trigger: 'When you tap Download.',
    service: 'Google Cloud Storage, where Mozilla keeps its models',
    sent: 'Which language pair you asked for. No titles or lyrics: they are translated on this phone.',
  },
];
