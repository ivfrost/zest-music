export interface LicenseSection {
  id: string;
  title: string;
  /** Empty for a title that only groups the sections after it. */
  body: string;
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

/** One section per Markdown heading. Headings inside code blocks are text. */
export function licenseSections(markdown: string): LicenseSection[] {
  const sections: { title: string; lines: string[] }[] = [];
  let fenced = false;
  for (const line of markdown.split('\n')) {
    if (line.startsWith('```')) {
      fenced = !fenced;
      continue;
    }
    const heading = fenced ? null : /^#{1,6} (.*)$/.exec(line);
    if (heading) sections.push({ title: heading[1] ?? '', lines: [] });
    else sections.at(-1)?.lines.push(line);
  }
  return sections.map(({ title, lines }, index) => ({
    id: String(index),
    title: readable(title),
    body: readable(lines.join('\n')),
  }));
}
