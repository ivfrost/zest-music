import { ConsentDialog } from '@/components/ConsentDialog';
import { PressableScale } from '@/components/PressableScale';
import { addSongToPlaylist } from '@/db/library';
import { useFavorites } from '@/hooks/useFavorites';
import { useFavoriteSync } from '@/hooks/useListenBrainz';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import useMusicLocations from '@/hooks/useMusicLocation';
import { useLibraryDatabase } from '@/hooks/usePlaylists';
import { createMatcher } from '@/lib/discover/matching';
import {
  type ImportPlan,
  describeNothingToImport,
  planFavoritesImport,
} from '@/lib/listenbrainz/importFavorites';
import { getListenBrainz } from '@/lib/listenbrainz/service';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

function summary(plan: ImportPlan): string {
  return `${plan.found} of ${plan.total} found in your library.`;
}

function details(plan: ImportPlan): string[] {
  const lines = [
    `${summary(plan)} ${plan.add.length} will be added to Favorites. Nothing is removed.`,
  ];
  if (plan.unmatched.length > 0) {
    lines.push(`Not found:\n${plan.unmatched.join('\n')}`);
  }
  return lines;
}

/** Adds the tracks favorited on ListenBrainz to Favorites, after asking. */
export function FavoritesImport({
  offer,
  onOffered,
  disabled,
}: {
  /** Look once without being asked, right after connecting. */
  offer: boolean;
  onOffered: () => void;
  disabled: boolean;
}) {
  const db = useLibraryDatabase();
  const { songs, artistNameById } = useMusicLocations();
  const { playlistId, songIds } = useFavorites();
  const { tracksFor } = useFavoriteSync();
  const { rippleColor } = useMaterialTheme();
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  /** `asked` is false for the offer, which stays quiet with nothing to add. */
  const check = async (asked: boolean) => {
    const engine = getListenBrainz();
    if (!engine) return;
    setBusy(true);
    setMessage(null);
    const result = await engine.fetchFavorites();
    setBusy(false);
    if (!result.ok) {
      if (asked) setMessage('Could not read your favorites. Try again.');
      return;
    }
    const find = createMatcher(
      songs.map(song => ({
        songId: song.id,
        title: song.title,
        artists: song.artistIds.flatMap(id => artistNameById.get(id) ?? []),
        recordingMbid: song.musicBrainzRecordingId ?? null,
      })),
    );
    const removing = new Set(
      songs
        .filter(song => {
          const [track] = tracksFor(new Set([song.id]));
          return track ? engine.isRemovalPending(track) : false;
        })
        .map(song => song.id),
    );
    const next = planFavoritesImport(result.favorites, find, songIds, removing);
    if (next.add.length > 0) {
      setPlan(next);
    } else if (asked) {
      setMessage(describeNothingToImport(next));
    }
  };

  useEffect(() => {
    if (!offer || songs.length === 0 || !playlistId) return;
    onOffered();
    void check(false);
  }, [offer, songs.length, playlistId]);

  const add = async (chosen: ImportPlan) => {
    setPlan(null);
    if (!playlistId) return;
    let added = 0;
    for (const { songId, favorite } of chosen.add) {
      const [track] = tracksFor(new Set([songId]));
      // Recorded first, so a sync cannot send it straight back.
      if (track) {
        getListenBrainz()?.noteImported([
          {
            track,
            recordingMbid: favorite.recordingMbid,
            recordingMsid: favorite.recordingMsid,
          },
        ]);
      }
      const isNew = await addSongToPlaylist(
        db,
        songId,
        playlistId,
        favorite.createdAt ?? Date.now(),
      );
      if (isNew) added += 1;
    }
    setMessage(
      `${added} added to Favorites.${
        chosen.unmatched.length > 0
          ? ` ${chosen.unmatched.length} not found in your library.`
          : ''
      }`,
    );
  };

  return (
    <View>
      <View className="overflow-hidden rounded-md3-full">
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="Import favorites"
          accessibilityState={{ disabled: disabled || busy, busy }}
          disabled={disabled || busy}
          onPress={() => void check(true)}
          android_ripple={{ color: rippleColor }}
          className="min-h-12 items-center justify-center rounded-md3-full bg-surface-container-high px-5"
          style={disabled ? { opacity: 0.38 } : undefined}
        >
          <Text className="text-label-large font-semibold text-primary">
            {busy ? 'Reading favorites…' : 'Import favorites'}
          </Text>
        </PressableScale>
      </View>
      {message ? (
        <Text
          accessibilityLiveRegion="polite"
          className="mt-2 text-center text-body-small text-on-surface-variant"
        >
          {message}
        </Text>
      ) : null}
      <ConsentDialog
        visible={plan !== null}
        title="Import favorites from ListenBrainz?"
        paragraphs={plan ? details(plan) : []}
        confirmLabel="Import"
        onClose={() => setPlan(null)}
        onConfirm={() => {
          if (plan) void add(plan);
        }}
      />
    </View>
  );
}
