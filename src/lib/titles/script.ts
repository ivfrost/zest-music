// Ranges rather than \p{Script=…}, which not every engine supports.
const LATIN = /^[A-Za-zªºÀ-ÖØ-öø-ɏḀ-ỿ]+$/;

const SCRIPTS: readonly [string, RegExp][] = [
  // Kana first: Japanese titles often mix it with Han characters.
  ['Japanese', /[぀-ヿ]/],
  ['Korean', /[ᄀ-ᇿ가-힯]/],
  ['Chinese', /[㐀-鿿]/],
  ['Cyrillic', /[Ѐ-ԯ]/],
  ['Greek', /[Ͱ-Ͽ]/],
  ['Armenian', /[԰-֏]/],
  ['Hebrew', /[֐-׿]/],
  ['Arabic', /[؀-ۿ]/],
  ['Devanagari', /[ऀ-ॿ]/],
  ['Thai', /[฀-๿]/],
  ['Georgian', /[Ⴀ-ჿ]/],
];

const letters = (text: string) => text.replace(/[^\p{L}]/gu, '');

/** True when the title has letters and every one of them is Latin. */
export function isLatinTitle(title: string): boolean {
  return LATIN.test(letters(title));
}

/** The script of a non-Latin title, or null when there is nothing to offer. */
export function scriptName(title: string): string | null {
  const found = letters(title);
  if (!found || LATIN.test(found)) return null;
  return SCRIPTS.find(([, range]) => range.test(found))?.[0] ?? null;
}
