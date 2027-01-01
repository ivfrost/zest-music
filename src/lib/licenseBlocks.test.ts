import { describe, expect, it } from 'vitest';
import { licenseBlocks } from './licenseBlocks';

describe('licenseBlocks', () => {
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
