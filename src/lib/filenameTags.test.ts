import { describe, expect, it } from 'vitest';
import { parseName } from './filenameTags';
import { artistMatchKey } from './musicMetadata';

const known = (...names: string[]) =>
  new Map(names.map(name => [artistMatchKey(name), name]));
const read = (artist: string, title: string) => ({ artist, title });

describe('parseName', () => {
  it.each([
    ['Mira Vale - Paper Boats', 'Mira Vale', 'Paper Boats'],
    ['Mira Vale – Paper Boats', 'Mira Vale', 'Paper Boats'],
    ['Mira Vale — Paper Boats', 'Mira Vale', 'Paper Boats'],
    ['Mira Vale － Paper Boats', 'Mira Vale', 'Paper Boats'],
    ['Jo-Lin Park - Half-Light', 'Jo-Lin Park', 'Half-Light'],
    ['- Mira Vale - Paper Boats', 'Mira Vale', 'Paper Boats'],
    [
      '- Mira Vale - Paper Boats (1983 video) [aB3_dE-6hIj]',
      'Mira Vale',
      'Paper Boats',
    ],
    [
      'Mira Vale - Paper Boats (2010 Official Video)',
      'Mira Vale',
      'Paper Boats',
    ],
    [
      'Mira Vale - Paper Boats (Official Video) (4K Remaster)',
      'Mira Vale',
      'Paper Boats',
    ],
    ['【MV】Mira Vale - Paper Boats [HD](1)', 'Mira Vale', 'Paper Boats'],
    ['Mira Vale - Paper Boats [aB3_dE-6hIj]', 'Mira Vale', 'Paper Boats'],
    ['Mira Vale - Paper Boats (Live)', 'Mira Vale', 'Paper Boats (Live)'],
    ['01. Mira Vale - Paper Boats', 'Mira Vale', 'Paper Boats'],
    ['03 - Mira Vale - Paper Boats', 'Mira Vale', 'Paper Boats'],
    [
      'Mira Vale ft. Oto Ren - Paper Boats',
      'Mira Vale',
      'Paper Boats (feat. Oto Ren)',
    ],
    ['星野あおい - 紙の舟', '星野あおい', '紙の舟'],
    ['Мира Вейл - Лодки', 'Мира Вейл', 'Лодки'],
    ['Mira Vale - Don_t Wait', 'Mira Vale', 'Don_t Wait'],
    ['Mira⧸Vale - Boats', 'Mira/Vale', 'Boats'],
    ['Mira & Oto - Boats', 'Mira & Oto', 'Boats'],
  ])('reads %s', (name, artist, title) => {
    expect(parseName(name, known())).toEqual(read(artist, title));
  });

  it('uses the known spelling', () => {
    expect(parseName('MIRA VALE - Boats', known('Mira Vale'))).toEqual(
      read('Mira Vale', 'Boats'),
    );
  });

  it('restores a sanitized artist that is known', () => {
    expect(parseName('Mira_s Band - Boats', known("Mira's Band"))).toEqual(
      read("Mira's Band", 'Boats'),
    );
  });

  it.each([
    'Half-Light',
    'コーヒーブレイク',
    'Paper Boats _ Mira Vale',
    'Paper Boats／Mira Vale',
    '03 - Paper Boats',
    '03. Paper Boats',
    '- Paper Boats',
    'Mira Vale - ',
    'Mira Vale - (Official Video)',
  ])('does not split %s', name => {
    expect(parseName(name, known())).toBeNull();
  });

  it.each(['Recording - 2024-01-01', 'Chapter 4 - The Return', 'Track - 07'])(
    'leaves out %s, which names no artist',
    name => {
      expect(parseName(name, known())).toBeNull();
    },
  );

  it('keeps every later separator in the title', () => {
    expect(parseName('Mira Vale - Boats - Part Two', known())).toEqual(
      read('Mira Vale', 'Boats - Part Two'),
    );
  });
});
