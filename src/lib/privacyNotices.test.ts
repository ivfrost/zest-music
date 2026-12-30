import {
  ARTIST_IMAGE_CONSENT_PARAGRAPHS,
  DEEZER_CONSENT_PARAGRAPHS,
  PRIVACY_SERVICE_NOTICES,
} from '@/lib/privacyNotices';
import { describe, expect, it } from 'vitest';

describe('privacy notices', () => {
  it('lists every network service with what is sent and the IP warning', () => {
    expect(PRIVACY_SERVICE_NOTICES.map(notice => notice.id)).toEqual([
      'artist-images',
      'deezer',
      'external-search',
    ]);
    for (const notice of PRIVACY_SERVICE_NOTICES) {
      expect(notice.trigger.length).toBeGreaterThan(0);
      expect(notice.service.length).toBeGreaterThan(0);
      expect(notice.sent).toMatch(/IP address/i);
    }
  });

  it('states that artist images and Deezer are off by default and opt-in', () => {
    expect(PRIVACY_SERVICE_NOTICES[0].trigger).toMatch(/Off by default/);
    expect(PRIVACY_SERVICE_NOTICES[1].trigger).toMatch(/Off by default/);
    expect(ARTIST_IMAGE_CONSENT_PARAGRAPHS.join(' ')).toMatch(
      /Deezer is a separate opt-in/,
    );
    expect(DEEZER_CONSENT_PARAGRAPHS.join(' ')).toMatch(/IP address/);
  });
});
