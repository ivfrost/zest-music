import catalog from './catalog.json';

type Entry = { path: string; size: number; md5: string };
const MODELS = catalog.models as Record<string, Record<string, Entry>>;

/** The directions needed, through English when neither side is English. */
export function translationRoute(from: string, to: string): string[] | null {
  if (!from || from === to) return null;
  const route =
    from === 'en' || to === 'en'
      ? [`${from}-${to}`]
      : [`${from}-en`, `en-${to}`];
  return route.every(pair => MODELS[pair]) ? route : null;
}

export function missingPairs(
  route: readonly string[],
  installed: readonly string[],
): string[] {
  return route.filter(pair => !installed.includes(pair));
}

export function modelFiles(pair: string) {
  return Object.entries(MODELS[pair] ?? {}).map(([role, file]) => ({
    role,
    url: `${catalog.baseUrl}/${file.path}`,
    size: file.size,
    md5: file.md5,
  }));
}

export function downloadMegabytes(pairs: readonly string[]): number {
  const bytes = pairs
    .flatMap(modelFiles)
    .reduce((total, file) => total + file.size, 0);
  return Math.round(bytes / 1_000_000);
}

/** Changes when a model does, so saved translations are made again. */
export function modelId(route: readonly string[]): string {
  return route.map(pair => MODELS[pair]?.model?.md5 ?? pair).join(' ');
}
