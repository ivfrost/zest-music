import { getSongDisplayInfo } from '@/audio/trackHelpers';
import { CenteredDialog } from '@/components/CenteredDialog';
import useMusicLocations from '@/hooks/useMusicLocation';
import { usePreferences } from '@/hooks/usePreferences';
import { useSongDetails } from '@/hooks/useSongDetails';
import { qualityLabel } from '@/lib/audioQuality';
import { readNameMatch } from '@/lib/names/service';
import { ScrollView, Text, View } from 'react-native';

type Field = [label: string, value: string | null | undefined];

function Block({ title, fields }: { title: string; fields: Field[] }) {
  const known = fields.filter((field): field is [string, string] =>
    Boolean(field[1]),
  );
  if (known.length === 0) return null;
  return (
    <View className="gap-2">
      <Text className="text-title-small font-semibold text-primary">
        {title}
      </Text>
      {known.map(([label, value]) => (
        <View key={label}>
          <Text className="text-label-medium text-on-surface-variant">
            {label}
          </Text>
          <Text className="text-body-large text-on-surface">{value}</Text>
        </View>
      ))}
    </View>
  );
}

/** A window over the player, so nothing behind can be touched or seeked. */
export function SongInfoDialog({
  uri,
  onClose,
}: {
  uri: string;
  onClose: () => void;
}) {
  const { artistNameById } = useMusicLocations();
  const { preferences } = usePreferences();
  const { song, origin, fromTitle } = useSongDetails(uri);
  if (!song) return null;

  const { title, artist } = getSongDisplayInfo(song, artistNameById);
  const match = preferences.musicBrainzLookup ? readNameMatch(uri) : null;
  const quality = qualityLabel(song);

  return (
    <CenteredDialog visible title="Song info" onClose={onClose}>
      <ScrollView contentContainerClassName="gap-6 px-6 pb-6">
        <View>
          <Text className="text-title-large font-semibold text-on-surface">
            {title}
          </Text>
          <Text className="text-body-large text-on-surface-variant">
            {artist}
          </Text>
          {fromTitle ? (
            <Text className="mt-1 text-body-small text-on-surface-variant">
              Artist taken from title
            </Text>
          ) : null}
        </View>
        <Block
          title="Original video"
          fields={[
            ['Original title', origin?.originalTitle],
            ['Channel', origin?.channel],
            ['Uploaded', origin?.uploadDate],
          ]}
        />
        <Block
          title="Song details"
          fields={[
            ['Artist on MusicBrainz', match?.artist],
            ['Release', match?.album],
            ['First released', match?.firstReleased],
          ]}
        />
        <Block
          title="File"
          fields={[
            ['Format', song.codec],
            ['Quality', quality === song.codec ? null : quality],
            [
              'Size',
              song.size > 0 ? `${(song.size / 1_000_000).toFixed(1)} MB` : null,
            ],
          ]}
        />
      </ScrollView>
    </CenteredDialog>
  );
}
