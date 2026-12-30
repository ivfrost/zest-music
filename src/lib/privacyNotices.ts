export const ARTIST_IMAGE_CONSENT_PARAGRAPHS = [
  'When on, Zest Music looks up portraits for artists in your library. It sends artist names (and MusicBrainz artist IDs when your files have them) to MusicBrainz and Wikidata, then requests an image file from Wikimedia Commons.',
  'These services see your IP address. Lookups only run for artists shown on screen and are cached on this device.',
  'Turning this off stops queued lookups. Already downloaded portraits stay on this device and remain visible without any request.',
  'Deezer is a separate opt-in and is not enabled by this switch.',
] as const;

export const DEEZER_CONSENT_PARAGRAPHS = [
  'Deezer fallback sends artist names to api.deezer.com when no portrait was found on Wikimedia, and loads images from Deezer image servers.',
  'Deezer sees your IP address. This is separate from artist images and can be turned off independently.',
] as const;

export type PrivacyServiceNotice = {
  id: string;
  title: string;
  trigger: string;
  service: string;
  sent: string;
};

export const PRIVACY_SERVICE_NOTICES: readonly PrivacyServiceNotice[] = [
  {
    id: 'artist-images',
    title: 'Artist images',
    trigger:
      'Off by default. Only after you turn it on and for artists shown on screen that are not cached.',
    service:
      'MusicBrainz (musicbrainz.org), Wikidata (wikidata.org), Wikimedia Commons (commons.wikimedia.org)',
    sent: 'Artist name; MusicBrainz artist ID if your file tags include one; Wikidata entity ID; Wikimedia image file name. Image files are downloaded from Wikimedia Commons. Each service sees your IP address.',
  },
  {
    id: 'deezer',
    title: 'Deezer fallback',
    trigger:
      'Off by default and separate from artist images. Only after you turn it on, for artists without a Wikimedia portrait.',
    service: 'Deezer (api.deezer.com and Deezer image servers)',
    sent: 'Artist name for lookup; image downloads from Deezer. Deezer sees your IP address.',
  },
  {
    id: 'external-search',
    title: 'External search (YouTube, NewPipe, browser)',
    trigger: 'Only when you choose to open a search.',
    service: 'The app or browser you choose',
    sent: 'The search text is handed to that app or browser. Zest Music makes no request itself. The other app sees the query and your IP address.',
  },
];
