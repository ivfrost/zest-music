/** Who made an artist picture, as Wikimedia Commons publishes it. */
export type ImageCredit = {
  author: string | null;
  license: string | null;
  /** The file page, which links the license. */
  page: string;
};

const COMMONS_PAGE_PREFIX = 'https://commons.wikimedia.org/';

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

function decodeEntity(match: string, body: string): string {
  if (body.startsWith('#')) {
    const hex = body[1] === 'x' || body[1] === 'X';
    const code = Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
  }
  return ENTITIES[body] ?? match;
}

/** Commons metadata values are HTML. Null when no text is left. */
function plainText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#?[a-z0-9]+);/gi, decodeEntity)
    .replace(/\s+/g, ' ')
    .trim();
  return text || null;
}

/** A stored credit, or null when it cannot be shown. */
export function parseCredit(raw: unknown): ImageCredit | null {
  if (!raw || typeof raw !== 'object') return null;
  const { author, license, page } = raw as Record<string, unknown>;
  if (typeof page !== 'string' || !page.startsWith(COMMONS_PAGE_PREFIX)) {
    return null;
  }
  return {
    author: typeof author === 'string' ? author : null,
    license: typeof license === 'string' ? license : null,
    page,
  };
}

type CommonsImageInfo = {
  descriptionurl?: unknown;
  extmetadata?: Record<string, { value?: unknown } | undefined>;
};

/** Reads an `imageinfo` response requested with `formatversion=2`. */
export function creditFromCommons(data: unknown): ImageCredit | null {
  const info = (
    data as { query?: { pages?: { imageinfo?: CommonsImageInfo[] }[] } } | null
  )?.query?.pages?.[0]?.imageinfo?.[0];
  if (!info) return null;

  const meta = info.extmetadata ?? {};
  return parseCredit({
    author: plainText(meta.Attribution?.value) ?? plainText(meta.Artist?.value),
    license: plainText(meta.LicenseShortName?.value),
    page: info.descriptionurl,
  });
}

/** The part of the credit line that may be cut short. */
export function creditName(credit: ImageCredit): string {
  return `Picture: ${credit.author ?? 'Wikimedia Commons'}`;
}

/** The whole credit, as a screen reader says it. */
export function creditLine(credit: ImageCredit): string {
  return [creditName(credit), credit.license].filter(Boolean).join(' · ');
}
