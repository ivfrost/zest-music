export interface LicenseSection {
  id: string;
  title: string;
  body: string;
  /** A title over the components after it, with the body as its caption. */
  header: boolean;
}

/**
 * Drops Markdown marks and joins lines that a fixed width wrapped. Indented
 * text and lists keep their lines.
 */
function readable(text: string): string {
  return text
    .replace(/^\|[\s|:-]+\|$\n?/gm, '')
    .replace(/^\|\s*(.*?)\s*\|$/gm, (_row, cells: string) =>
      cells.split(/\s*\|\s*/).join(' · '),
    )
    .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '$1 ($2)')
    .replace(/\[([^\]]+)\]\((?!https?:)[^)]+\)/g, '$1')
    .replace(/<(https?:[^>]+)>/g, '$1')
    .replace(/\*\*|`/g, '')
    .replace(/(\S.{55,})\n(?=[^\s\-*|\d(·])/g, '$1 ')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\n+|\s+$/g, '');
}

/**
 * Level 2 headings group the components, which have level 3 and deeper. Level 1
 * is the file's own title. Headings inside code blocks are text. A header's
 * tables are left out, since they repeat the components listed below it.
 */
export function licenseSections(markdown: string): LicenseSection[] {
  const sections: { title: string; level: number; lines: string[] }[] = [];
  let fenced = false;
  for (const line of markdown.split('\n')) {
    if (line.startsWith('```')) {
      fenced = !fenced;
      continue;
    }
    const heading = fenced ? null : /^(#{1,6}) (.*)$/.exec(line);
    if (heading) {
      sections.push({
        title: heading[2] ?? '',
        level: heading[1]?.length ?? 1,
        lines: [],
      });
    } else sections.at(-1)?.lines.push(line);
  }
  return sections
    .filter(({ level }) => level > 1)
    .map(({ title, level, lines }, index) => {
      const header = level === 2;
      const kept = header ? lines.filter(line => !line.startsWith('|')) : lines;
      return {
        id: String(index),
        title: readable(title),
        body: readable(kept.join('\n')),
        header,
      };
    });
}
