import { SongRow } from '@/components/SongRow';
import type { LyricSongMatch } from '@/hooks/useLyricSearch';
import type { Song } from '@/types/songs';
import { Text, View } from 'react-native';

type LyricMatchesProps = {
  matches: readonly LyricSongMatch[];
  describe: (song: Song) => {
    title: string;
    artist: string;
    artworkUri: string | null;
  };
  currentUri: string | null;
  iconColor: string;
  rippleColor: string;
  onPress: (match: LyricSongMatch) => void;
  onLongPress: (song: Song) => void;
};

/** The "Lyrics" section under the title and artist matches. */
export function LyricMatches({
  matches,
  describe,
  currentUri,
  iconColor,
  rippleColor,
  onPress,
  onLongPress,
}: LyricMatchesProps) {
  if (matches.length === 0) return null;
  return (
    <View>
      <Text
        accessibilityRole="header"
        className="px-4 pb-1 pt-4 text-label-large font-medium text-on-surface-variant"
      >
        Lyrics
      </Text>
      {matches.map(match => {
        const { title, artist, artworkUri } = describe(match.song);
        return (
          <SongRow
            key={match.uri}
            title={title}
            subtitle={`“${match.line}” · ${artist || 'Unknown Artist'}`}
            artworkUri={artworkUri}
            durationSeconds={match.song.duration}
            highlighted={currentUri === match.uri}
            iconColor={iconColor}
            rippleColor={rippleColor}
            onPress={() => onPress(match)}
            onLongPress={() => onLongPress(match.song)}
          />
        );
      })}
    </View>
  );
}
