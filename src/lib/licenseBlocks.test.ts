import { describe, expect, it } from 'vitest';
import { licenseSections } from './licenseBlocks';

describe('licenseSections', () => {
  it('splits by heading and keeps headings inside code as text', () => {
    const sections = licenseSections(
      '## Group\n\n### Part\n\n```text\n# not a heading\n```\n',
    );

    expect(sections.map(({ title, body }) => [title, body])).toEqual([
      ['Group', ''],
      ['Part', '# not a heading'],
    ]);
  });

  it('cleans Markdown and joins wrapped lines', () => {
    const line =
      'This line is long enough to count as wrapped by a fixed width';
    const [section] = licenseSections(
      `## T\n${line}\nwith \`code\` and [docs](https://example.org).\n\n| A | B |\n| --- | --- |\n`,
    );

    expect(section?.body).toBe(
      `${line} with code and docs (https://example.org).\n\nA · B`,
    );
  });
});
