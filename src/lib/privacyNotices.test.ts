import {
  ARTIST_IMAGE_CONSENT_PARAGRAPHS,
  DEEZER_CONSENT_PARAGRAPHS,
  LISTENING_DATA_PRIVACY_TEXT,
  LRCLIB_CONSENT_PARAGRAPHS,
  PRIVACY_SERVICE_NOTICES,
} from '@/lib/privacyNotices';
import { describe, expect, it } from 'vitest';

describe('privacy notices', () => {
  it('lists every network service with what is sent and the IP warning', () => {
    expect(PRIVACY_SERVICE_NOTICES.map(notice => notice.id)).toEqual([
      'artist-images',
      'deezer',
      'external-search',
      'listenbrainz',
      'lrclib',
      'find-it',
    ]);
    for (const notice of PRIVACY_SERVICE_NOTICES) {
      expect(notice.trigger.length).toBeGreaterThan(0);
      expect(notice.service.length).toBeGreaterThan(0);
      expect(notice.sent).toMatch(/IP address/i);
    }
  });

  it('keeps consent dialogs short and free of endpoints or IP wording', () => {
    const consentText = [
      ...ARTIST_IMAGE_CONSENT_PARAGRAPHS,
      ...DEEZER_CONSENT_PARAGRAPHS,
    ].join(' ');
    expect(consentText).not.toMatch(/http/i);
    expect(consentText).not.toMatch(/IP address/i);
    expect(ARTIST_IMAGE_CONSENT_PARAGRAPHS.join(' ')).toBe(
      'Zest Music will send artist names from your library to online services to fetch portraits.',
    );
    expect(ARTIST_IMAGE_CONSENT_PARAGRAPHS.length).toBeLessThanOrEqual(2);
    expect(DEEZER_CONSENT_PARAGRAPHS.length).toBeLessThanOrEqual(2);
  });

  it('covers ListenBrainz and Find it in the privacy screen data', () => {
    expect(PRIVACY_SERVICE_NOTICES[3].sent).toMatch(/artist and title lookups/);
    expect(PRIVACY_SERVICE_NOTICES[5].title).toBe('Find it');
    expect(PRIVACY_SERVICE_NOTICES[5].service).toMatch(/MusicBrainz/);
    expect(PRIVACY_SERVICE_NOTICES[5].service).toMatch(/Bandcamp/);
  });

  it('says what LRCLIB receives, and never that nothing is uploaded', () => {
    const text = [
      ...LRCLIB_CONSENT_PARAGRAPHS,
      PRIVACY_SERVICE_NOTICES[4].sent,
    ].join(' ');
    expect(text).toMatch(/title, artist, album and length/i);
    expect(text).not.toMatch(/nothing is uploaded/i);
  });

  it('states that listening data is local and excluded from backups', () => {
    expect(LISTENING_DATA_PRIVACY_TEXT).toContain(
      'Stored only on this device and not included in device backups.',
    );
  });

  it('says what an exported file exposes and what keeps it', () => {
    expect(LISTENING_DATA_PRIVACY_TEXT).toContain('not encrypted');
    expect(LISTENING_DATA_PRIVACY_TEXT).toContain('cloud');
    expect(LISTENING_DATA_PRIVACY_TEXT).toContain(
      'does not delete exported files',
    );
  });
});
