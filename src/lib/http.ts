export const USER_AGENT =
  'ZestMusic/1.0 ( https://github.com/ivfrost/zest-music )';

/** Wikimedia rejects requests without a descriptive User-Agent, including images. */
export function imageSource(uri: string) {
  return uri.startsWith('http')
    ? { uri, headers: { 'User-Agent': USER_AGENT } }
    : { uri };
}
