import {
  ARTIST_IMAGE_CONSENT_PARAGRAPHS,
  ENGLISH_TITLE_CONSENT_PARAGRAPHS,
  EXPORT_WARNING_PARAGRAPHS,
  LISTENING_DATA_PRIVACY_TEXT,
  LRCLIB_CONSENT_PARAGRAPHS,
  PRIVACY_SERVICE_NOTICES,
} from '@/lib/privacyNotices';
import { describe, expect, it } from 'vitest';

describe('privacy notices', () => {
  it('lists every network service and what is sent', () => {
    expect(PRIVACY_SERVICE_NOTICES.map(notice => notice.id)).toEqual([
      'artist-images',
      'external-search',
      'listenbrainz',
      'lrclib',
      'find-it',
      'english-titles',
      'translation-models',
    ]);
    for (const notice of PRIVACY_SERVICE_NOTICES) {
      expect(notice.trigger.length).toBeGreaterThan(0);
      expect(notice.service.length).toBeGreaterThan(0);
      expect(notice.sent.length).toBeGreaterThan(0);
      // The screen says it once, above the cards.
      expect(notice.sent).not.toMatch(/IP address/i);
    }
  });

  it('keeps consent dialogs short and free of endpoints or IP wording', () => {
    const consentText = [...ARTIST_IMAGE_CONSENT_PARAGRAPHS].join(' ');
    expect(consentText).not.toMatch(/http/i);
    expect(consentText).not.toMatch(/IP address/i);
    expect(ARTIST_IMAGE_CONSENT_PARAGRAPHS.join(' ')).toBe(
      'Zest Music will send artist names and MusicBrainz artist IDs from your library to MusicBrainz, Wikidata, Wikipedia and Wikimedia Commons to find portraits.',
    );
    expect(ARTIST_IMAGE_CONSENT_PARAGRAPHS.length).toBeLessThanOrEqual(2);
  });

  it('covers ListenBrainz and Find it in the privacy screen data', () => {
    expect(PRIVACY_SERVICE_NOTICES[2].sent).toMatch(
      /MusicBrainz IDs and the app version\. Artist and title, to match songs/,
    );
    expect(PRIVACY_SERVICE_NOTICES[4].title).toBe('Find it');
    expect(PRIVACY_SERVICE_NOTICES[4].service).toMatch(/MusicBrainz/);
    expect(PRIVACY_SERVICE_NOTICES[4].service).toMatch(/Bandcamp/);
  });

  it('says what LRCLIB receives, and never that nothing is uploaded', () => {
    const text = [
      ...LRCLIB_CONSENT_PARAGRAPHS,
      PRIVACY_SERVICE_NOTICES[3].sent,
    ].join(' ');
    expect(text).toMatch(/title, artist, album and length/i);
    expect(text).not.toMatch(/nothing is uploaded/i);
  });

  it('says that names read from files are looked up', () => {
    expect(ENGLISH_TITLE_CONSENT_PARAGRAPHS.join(' ')).toMatch(/file names/);
    expect(ENGLISH_TITLE_CONSENT_PARAGRAPHS.join(' ')).toMatch(/Cover Art/);
    expect(PRIVACY_SERVICE_NOTICES[5].sent).toMatch(/file name/);
  });

  it('states that listening data is local and excluded from backups', () => {
    expect(LISTENING_DATA_PRIVACY_TEXT).toContain(
      "Stored only on this device. Phone backups don't include it.",
    );
  });

  it('warns at export what the file exposes', () => {
    const warning = EXPORT_WARNING_PARAGRAPHS.join(' ');
    expect(warning).toContain('no password');
    expect(warning).toContain('cloud');
    expect(warning).toContain('Delete it');
  });
});

describe('artist image privacy text', () => {
  const consent = ARTIST_IMAGE_CONSENT_PARAGRAPHS.join(' ');
  const notice = PRIVACY_SERVICE_NOTICES.find(
    ({ id }) => id === 'artist-images',
  );

  it('names every service a lookup contacts', () => {
    for (const service of [
      'MusicBrainz',
      'Wikidata',
      'Wikipedia',
      'Wikimedia Commons',
    ]) {
      expect(consent).toContain(service);
      expect(notice?.service).toContain(service);
    }
  });
});
