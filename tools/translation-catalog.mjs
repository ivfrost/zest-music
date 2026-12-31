// Rebuilds src/lib/translation/catalog.json from Mozilla's model registry.
// The app downloads only the files pinned there. Run: node tools/translation-catalog.mjs
import { writeFileSync } from 'node:fs';

const BASE =
  'https://storage.googleapis.com/moz-fx-translations-data--303e-prod-translations-data';
// The languages of src/lib/translation/languages.ts, each to and from English.
const LANGUAGES = 'ru uk es fr de it pt pl ja zh ko'.split(' ');
const PREFERRED = ['Release Android', 'Release'];

const registry = await (await fetch(`${BASE}/db/models.json`)).json();

async function describe(path) {
  const response = await fetch(`${BASE}/${path}`, { method: 'HEAD' });
  const md5 = /md5=([^,\s]+)/.exec(response.headers.get('x-goog-hash') ?? '');
  const size = Number(response.headers.get('content-length'));
  if (!response.ok || !md5 || !size) throw new Error(`No metadata: ${path}`);
  return { path, size, md5: md5[1] };
}

const models = {};
for (const code of LANGUAGES) {
  for (const pair of [`${code}-en`, `en-${code}`]) {
    const entry = PREFERRED.map(status =>
      registry.models[pair]?.find(model => model.releaseStatus === status),
    ).find(Boolean);
    if (!entry) continue;
    models[pair] = Object.fromEntries(
      await Promise.all(
        Object.entries(entry.files).map(async ([role, file]) => [
          role,
          await describe(file.path),
        ]),
      ),
    );
  }
}

writeFileSync(
  new URL('../src/lib/translation/catalog.json', import.meta.url),
  `${JSON.stringify({ baseUrl: BASE, models }, null, 2)}\n`,
);
console.log(`${Object.keys(models).length} pairs`);
