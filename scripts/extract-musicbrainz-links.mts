/**
 * One-time step: keeps the direct "subgenre of" and "fusion of" links of a
 * MusicBrainz core dump (CC0). Extract mbdump/{genre,l_genre_genre,link,
 * link_type} and TIMESTAMP from mbdump.tar.bz2, then:
 *
 *   node --no-warnings scripts/extract-musicbrainz-links.mts <directory>
 */
import { createReadStream, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const directory = process.argv[2];
if (!directory) throw new Error('Pass the extracted dump directory');

const rows = (name: string) =>
  readFileSync(join(directory, 'mbdump', name), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map(line => line.split('\t'));

const genres = new Map(rows('genre').map(row => [row[0], row[2]]));
const linkTypes = new Map(rows('link_type').map(row => [row[0], row[6]]));
const relations = rows('l_genre_genre');
const wanted = new Set(relations.map(row => row[1]));

// The link table covers every relationship in MusicBrainz, so stream it.
const typeOfLink = new Map<string, string>();
for await (const line of createInterface({
  input: createReadStream(join(directory, 'mbdump', 'link')),
})) {
  const [id, type] = line.split('\t', 2);
  if (wanted.has(id)) typeOfLink.set(id, type);
}

const pairs = relations.flatMap(([, link, first, second]) => {
  const type = linkTypes.get(typeOfLink.get(link) ?? '');
  const a = genres.get(first);
  const b = genres.get(second);
  if (!a || !b) throw new Error(`Link ${link} names an unknown genre`);
  // "subgenre" points from parent to child, "fusion of" from child to parent.
  if (type === 'subgenre') return [`${b}\t${a}\tsubgenre`];
  if (type === 'fusion of') return [`${a}\t${b}\tfusion`];
  return [];
});

const dumped = readFileSync(join(directory, 'TIMESTAMP'), 'utf8').trim();
writeFileSync(
  new URL('./genre-sources/musicbrainz-links.tsv', import.meta.url),
  `# MusicBrainz core data (CC0), dump of ${dumped}.\n# child\tparent\tkind\n${[...new Set(pairs)].sort().join('\n')}\n`,
);
console.log(`${new Set(pairs).size} links`);
