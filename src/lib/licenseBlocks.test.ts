import { describe, expect, it } from 'vitest';
import { licenseSections } from './licenseBlocks';

describe('licenseSections', () => {
  it('lists level 3 headings as components under level 2 headers', () => {
    const sections = licenseSections(
      '# Notices\n\nIntro.\n\n## Group\n\nWhere it comes from.\n\n| A | B |\n| --- | --- |\n\n### Part\n\n```text\n# not a heading\n```\n',
    );

    expect(
      sections.map(({ title, body, header }) => [title, body, header]),
    ).toEqual([
      ['Group', 'Where it comes from.', true],
      ['Part', '# not a heading', false],
    ]);
  });

  it('cleans Markdown and joins wrapped lines', () => {
    const line =
      'This line is long enough to count as wrapped by a fixed width';
    const [section] = licenseSections(
      `### T\n${line}\nwith \`code\` and [docs](https://example.org).\n\n| A | B |\n| --- | --- |\n`,
    );

    expect(section?.body).toBe(
      `${line} with code and docs (https://example.org).\n\nA · B`,
    );
  });
});
