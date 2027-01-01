const CODECS: [RegExp, string][] = [
  [/opus/i, 'Opus'],
  [/vorbis/i, 'Vorbis'],
  [/flac/i, 'FLAC'],
  [/alac/i, 'ALAC'],
  [/aac|mp4a/i, 'AAC'],
  [/layer 3|audio\/mpeg$|mp3/i, 'MP3'],
  [/pcm|audio\/raw/i, 'PCM'],
];
const LOSSLESS = new Set(['FLAC', 'ALAC', 'PCM']);

/** A readable name for a MIME type or a parser's codec string. */
export function codecName(codec: string | null | undefined): string | null {
  return CODECS.find(([pattern]) => pattern.test(codec ?? ''))?.[1] ?? null;
}

/** "Opus 127" or "FLAC 16/44.1". Null without a codec. */
export function qualityLabel(audio: {
  codec: string | null;
  bitrate: number | null;
  sampleRate: number | null;
  bitDepth: number | null;
}): string | null {
  const { codec, bitrate, sampleRate, bitDepth } = audio;
  if (!codec) return null;
  if (LOSSLESS.has(codec)) {
    return bitDepth && sampleRate
      ? `${codec} ${bitDepth}/${sampleRate / 1000}`
      : codec;
  }
  return bitrate ? `${codec} ${Math.round(bitrate / 1000)}` : codec;
}
