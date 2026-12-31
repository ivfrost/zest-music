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

export type PrivacyServiceNotice = {
  id: string;
  title: string;
  trigger: string;
  service: string;
  sent: string;
};

export const LISTENING_DATA_PRIVACY_TEXT = [
  'Stored only on this device and not included in device backups. It moves to a new phone only if you export it to a file and import it there.',
  'An exported file holds your Favorites and what you played, and when. It is not encrypted, so anyone or any app that can open the folder can read it, and a folder synced to a cloud service is copied there. Clearing history or removing the app does not delete exported files.',
].join('\n\n');

export const PRIVACY_SERVICE_NOTICES: readonly PrivacyServiceNotice[] = [
  {
    id: 'artist-images',
    title: 'Artist images',
    trigger:
      'Off by default. On, only for artists on screen that are not cached.',
    service:
      'MusicBrainz (musicbrainz.org/ws/2), Wikidata (wikidata.org/w/api.php), Wikimedia Commons (commons.wikimedia.org/wiki/Special:FilePath)',
    sent: 'Artist name; MusicBrainz artist ID when tagged; Wikidata entity ID; Wikimedia image file name. These services see your IP address.',
  },
  {
    id: 'deezer',
    title: 'Deezer fallback',
    trigger:
      'Off by default, separate from artist images. On, only when Wikimedia has no portrait.',
    service: 'Deezer (api.deezer.com and Deezer image servers)',
    sent: 'Artist name; image downloads. Deezer sees your IP address.',
  },
  {
    id: 'external-search',
    title: 'External search',
    trigger: 'Only when you choose to open a search.',
    service: 'The app or browser you choose',
    sent: 'Search text is passed to that app. Zest Music makes no request itself. That app sees the query and your IP address.',
  },
  {
    id: 'listenbrainz',
    title: 'ListenBrainz',
    trigger: 'Off by default. On only after you connect an account.',
    service: 'ListenBrainz (api.listenbrainz.org)',
    sent: 'Completed listens and Favorites, including earlier ones when you connect, favorite changes, artist and title lookups, your username to read recommendations, listen history and your favorited tracks, and track IDs to fetch their details. ListenBrainz sees your IP address.',
  },
  {
    id: 'lrclib',
    title: 'Synced lyrics',
    trigger:
      'Off by default. On, while the app is open, for songs without synced lyrics.',
    service: 'LRCLIB (lrclib.net/api/get)',
    sent: 'Title, artist, album and length of those songs. LRCLIB receives these details and sees your IP address. Music files and lyrics are not sent.',
  },
  {
    id: 'find-it',
    title: 'Find it',
    trigger: 'Only when you tap Find it.',
    service:
      'MusicBrainz (musicbrainz.org/ws/2) and Bandcamp (searched in your browser)',
    sent: 'The release and artist queried for purchase or Bandcamp links. These services see your IP address.',
  },
];
