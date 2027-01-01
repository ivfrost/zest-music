import { describe, expect, it } from 'vitest';
import { codecName, qualityLabel } from './audioQuality';

describe('codecName', () => {
  it.each([
    ['audio/opus', 'Opus'],
    ['Opus', 'Opus'],
    ['audio/mp4a-latm', 'AAC'],
    ['MPEG-4/AAC', 'AAC'],
    ['audio/mpeg', 'MP3'],
    ['MPEG 1 Layer 3', 'MP3'],
    ['audio/flac', 'FLAC'],
    ['Vorbis I', 'Vorbis'],
    ['audio/alac', 'ALAC'],
    ['audio/raw', 'PCM'],
  ])('names %s', (codec, name) => {
    expect(codecName(codec)).toBe(name);
  });

  it('is null for something unknown', () => {
    expect(codecName('audio/x-other')).toBeNull();
    expect(codecName(null)).toBeNull();
  });
});

describe('qualityLabel', () => {
  const none = { bitrate: null, sampleRate: null, bitDepth: null };

  it('gives the measured bitrate of a lossy file', () => {
    expect(qualityLabel({ ...none, codec: 'Opus', bitrate: 126847 })).toBe(
      'Opus 127',
    );
  });

  it('gives depth and rate of a lossless file', () => {
    expect(
      qualityLabel({
        codec: 'FLAC',
        bitrate: 900000,
        sampleRate: 44100,
        bitDepth: 16,
      }),
    ).toBe('FLAC 16/44.1');
  });

  it('leaves out what is unknown', () => {
    expect(qualityLabel({ ...none, codec: 'FLAC', sampleRate: 48000 })).toBe(
      'FLAC',
    );
    expect(qualityLabel({ ...none, codec: 'AAC' })).toBe('AAC');
    expect(qualityLabel({ ...none, codec: null, bitrate: 128000 })).toBeNull();
  });
});
