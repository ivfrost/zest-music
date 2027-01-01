import { foldForSearch } from '@/lib/search';

const LATIN: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  ґ: 'g',
  д: 'd',
  е: 'e',
  ё: 'e',
  є: 'e',
  ж: 'zh',
  з: 'z',
  и: 'i',
  і: 'i',
  ї: 'i',
  й: 'i',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'h',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'sch',
  ъ: '',
  ы: 'i',
  ь: '',
  э: 'e',
  ю: 'iu',
  я: 'ia',
};

const CYRILLIC = /\p{Script=Cyrillic}/u;

/** One spelling for the usual ways of writing Russian in Latin letters. */
function key(text: string): string {
  const latin = [...text.toLowerCase()]
    .map(letter => LATIN[letter] ?? letter)
    .join('');
  return foldForSearch(latin.replace(/_/g, ''))
    .replace(/shch/g, 'sch')
    .replace(/kh/g, 'h')
    .replace(/[yj]/g, 'i')
    .replace(/ii+/g, 'i')
    .replace(/(^|[aeiou ])ie/g, '$1e');
}

/** True when one name is the Latin spelling of the other, Cyrillic one. */
export function sameAcrossScripts(a: string, b: string): boolean {
  if (CYRILLIC.test(a) === CYRILLIC.test(b)) return false;
  const first = key(a);
  return first !== '' && first === key(b);
}
