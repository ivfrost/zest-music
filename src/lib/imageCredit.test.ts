import { creditFromCommons, creditLine, parseCredit } from '@/lib/imageCredit';
import { describe, expect, it } from 'vitest';

const PAGE = 'https://commons.wikimedia.org/wiki/File:Sample.jpg';

function response(extmetadata: Record<string, { value: string }>) {
  return {
    query: {
      pages: [{ imageinfo: [{ descriptionurl: PAGE, extmetadata }] }],
    },
  };
}

describe('creditFromCommons', () => {
  it('reads the author and license as plain text', () => {
    const data = response({
      Artist: {
        value:
          'Photo by <a href="//commons.wikimedia.org/wiki/User:A">Ana &amp; Bo</a><br>\n<span>2019</span>',
      },
      LicenseShortName: { value: 'CC BY-SA 4.0' },
    });

    expect(creditFromCommons(data)).toEqual({
      author: 'Photo by Ana & Bo 2019',
      license: 'CC BY-SA 4.0',
      page: PAGE,
    });
  });

  it('prefers the attribution line the author asked for', () => {
    const data = response({
      Artist: { value: 'Someone' },
      Attribution: { value: 'Someone / Example Archive' },
    });

    expect(creditFromCommons(data)?.author).toBe('Someone / Example Archive');
  });

  it('keeps the file page when the author is only an icon', () => {
    const data = response({ Artist: { value: '<img src="x.png">' } });

    expect(creditFromCommons(data)).toEqual({
      author: null,
      license: null,
      page: PAGE,
    });
  });

  it('gives no credit without a file page', () => {
    expect(creditFromCommons({ query: { pages: [{ missing: true }] } })).toBe(
      null,
    );
    expect(creditFromCommons(null)).toBe(null);
  });
});

describe('parseCredit', () => {
  it('accepts only a Commons file page', () => {
    const credit = { author: 'A', license: 'CC0', page: PAGE };
    expect(parseCredit(credit)).toEqual(credit);
    expect(parseCredit({ ...credit, page: 'https://example.org/' })).toBe(null);
    expect(parseCredit(undefined)).toBe(null);
  });
});

describe('creditLine', () => {
  it('names the author, or the source, and the license', () => {
    expect(creditLine({ author: 'A', license: 'CC BY 4.0', page: PAGE })).toBe(
      'Picture: A · CC BY 4.0',
    );
    expect(creditLine({ author: null, license: null, page: PAGE })).toBe(
      'Picture: Wikimedia Commons',
    );
  });
});
