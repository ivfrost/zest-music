import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const files = [
  'src/lib/genres.ts',
  'src/lib/similarity.ts',
  'src/lib/similarQueue.ts',
  'src/hooks/useSimilarQueue.ts',
  'src/audio/SimilarQueueSync.tsx',
];

describe('Phase 3 adds no network requests', () => {
  for (const file of files) {
    it(`${file} makes no network calls`, () => {
      const source = readFileSync(path.resolve(process.cwd(), file), 'utf8');
      expect(source).not.toMatch(/\bfetch\s*\(/);
      expect(source).not.toMatch(/XMLHttpRequest|WebSocket|EventSource/);
      expect(source).not.toMatch(/https?:\/\//);
    });
  }
});
