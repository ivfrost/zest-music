import { AudioFileBlob } from '@/lib/audioFileBlob';
import type { LibraryAudioFile } from '@/lib/musicIndexer';
import { File } from 'expo-file-system';
import { parseFromTokenizer } from 'music-metadata';
import { fromBlob } from 'strtok3';
import { readEmbeddedLyrics, readTextFile } from '../../../modules/audio-tags';
import type { ScannedSidecar } from '../../../modules/library-scan/src/LibraryScan';
import { type FoundLyrics, lrcFromSync, pickLyrics } from './pick';
import { parseLyrics } from './parse';

export type LyricsFile = LibraryAudioFile & {
  sidecar?: ScannedSidecar | null;
};

/** music-metadata's `TimestampFormat.milliseconds`. */
const MILLISECONDS = 2;

/** For formats the native parser does not read, such as Opus. */
async function readWithMusicMetadata(file: LyricsFile): Promise<string[]> {
  const tokenizer = fromBlob(
    new AudioFileBlob(new File(file.uri), file.size) as unknown as Blob,
    { fileInfo: { path: file.name, size: file.size } },
  );
  try {
    const metadata = await parseFromTokenizer(tokenizer, { skipCovers: true });
    return (metadata.common.lyrics ?? []).flatMap(tag => {
      if (tag.syncText.length > 0 && tag.timeStampFormat === MILLISECONDS) {
        return [lrcFromSync(tag.syncText)];
      }
      const text = tag.text ?? tag.syncText.map(line => line.text).join('\n');
      return text ? [text] : [];
    });
  } finally {
    await tokenizer.close();
  }
}

/**
 * The lyrics of one song, or null when it has none. Throws when a file cannot
 * be read, so the caller tries again later.
 */
export async function readSongLyrics(
  file: LyricsFile,
): Promise<FoundLyrics | null> {
  const sidecar = file.sidecar ? await readTextFile(file.sidecar.uri) : null;
  // A synced sidecar wins outright, so the audio file need not be opened.
  if (sidecar !== null && parseLyrics(sidecar)?.synced) {
    return { raw: sidecar, source: 'sidecar' };
  }

  let embedded: string[];
  try {
    embedded =
      (await readEmbeddedLyrics(file.uri)) ??
      (await readWithMusicMetadata(file));
  } catch (error) {
    // A damaged tag must not hide a usable sidecar.
    const usable = pickLyrics(sidecar, []);
    if (usable) return usable;
    throw error;
  }
  return pickLyrics(sidecar, embedded);
}
