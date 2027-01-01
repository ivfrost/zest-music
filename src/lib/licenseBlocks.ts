export interface LicenseBlock {
  id: string;
  heading: boolean;
  text: string;
}

/**
 * Drops Markdown marks and joins lines that a fixed width wrapped. Indented
 * text, lists and tables keep their lines.
 */
function readable(paragraph: string): string {
  return paragraph
    .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '$1 ($2)')
    .replace(/\[([^\]]+)\]\((?!https?:)[^)]+\)/g, '$1')
    .replace(/`/g, '')
    .replace(/(\S.{55,})\n(?=[^\s\-*|\d(])/g, '$1 ');
}

/** Splits the notices into paragraphs, so the list renders only what shows. */
export function licenseBlocks(markdown: string): LicenseBlock[] {
  return markdown
    .replace(/^```.*$/gm, '')
    .split(/\n\s*\n/)
    .filter(paragraph => paragraph.trim())
    .map((paragraph, index) => {
      const heading = /^#{1,6} /.test(paragraph);
      return {
        id: String(index),
        heading,
        text: heading ? paragraph.replace(/^#{1,6} /, '') : readable(paragraph),
      };
    });
}
