import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const files = [
  'src/lib/playSession.ts',
  'src/lib/trackIdentity.ts',
  'src/lib/playStats.ts',
  'src/audio/listeningEvents.ts',
  'src/audio/ListeningSync.tsx',
  'src/db/privateDb.ts',
  'src/db/relink.ts',
];

describe('Phase 2 adds no network requests', () => {
  for (const file of files) {
    it(`${file} makes no network calls`, () => {
      const source = readFileSync(path.resolve(process.cwd(), file), 'utf8');
      expect(source).not.toMatch(/\bfetch\s*\(/);
      expect(source).not.toMatch(/XMLHttpRequest|WebSocket|EventSource/);
      expect(source).not.toMatch(/https?:\/\//);
    });
  }
});
