export interface LicenseBlock {
  id: string;
  heading: boolean;
  text: string;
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
        text: heading ? paragraph.replace(/^#{1,6} /, '') : paragraph,
      };
    });
}
