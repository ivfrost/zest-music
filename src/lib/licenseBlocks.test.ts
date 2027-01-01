import { describe, expect, it } from 'vitest';
import { licenseBlocks } from './licenseBlocks';

describe('licenseBlocks', () => {
  it('joins wrapped lines and drops Markdown marks', () => {
    const line =
      'This line is long enough to count as wrapped by a fixed width';
    const [block] = licenseBlocks(
      `${line}\nand continues with \`code\` and [docs](https://example.org).`,
    );

    expect(block.text).toBe(
      `${line} and continues with code and docs (https://example.org).`,
    );
  });

  it('splits paragraphs, marks headings and drops code fences', () => {
    const blocks = licenseBlocks(
      '# Title\n\nSome text\nmore.\n\n```text\n  Indented\n```\n',
    );

    expect(blocks.map(({ heading, text }) => [heading, text])).toEqual([
      [true, 'Title'],
      [false, 'Some text\nmore.'],
      [false, '  Indented'],
    ]);
  });
});
