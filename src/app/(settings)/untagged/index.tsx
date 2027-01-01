import { CenteredDialog } from '@/components/CenteredDialog';
import { ConsentDialog } from '@/components/ConsentDialog';
import { PressableScale } from '@/components/PressableScale';
import { Snackbar, type SnackbarMessage } from '@/components/Snackbar';
import { TextField } from '@/components/TextField';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import useMusicLocations from '@/hooks/useMusicLocation';
import { useLibraryDatabase } from '@/hooks/usePlaylists';
import { usePreferences } from '@/hooks/usePreferences';
import { MINI_PLAYER_CLEARANCE } from '@/lib/layout';
import { checkRows } from '@/lib/names/checkRows';
import {
  inputOf,
  readCheck,
  settle,
  subscribeChecks,
} from '@/lib/names/checks';
import {
  type NameDecision,
  completeNames,
  needsDetails,
  readNames,
  saveNameDecisions,
  undoNameDecisions,
} from '@/lib/names/library';
import { ENGLISH_TITLE_CONSENT_PARAGRAPHS } from '@/lib/privacyNotices';
import type { Suggestion } from '@/lib/songNames';
import { STORAGE_KEYS, storage } from '@/lib/storage';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';

type Names = { artist: string; title: string };
function Button({
  label,
  onPress,
  filled,
  disabled,
}: {
  label: string;
  onPress: () => void;
  filled?: boolean;
  disabled?: boolean;
}) {
  const { rippleColor } = useMaterialTheme();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      android_ripple={{ color: rippleColor }}
      // Solid colours when disabled: a faded pill showed a ring around it.
      className={`min-h-12 items-center justify-center overflow-hidden rounded-md3-full px-5 ${filled ? (disabled ? 'bg-surface-container-highest' : 'bg-primary') : ''}`}
    >
      <Text
        className={`text-label-large font-semibold ${disabled ? 'text-on-surface-variant' : filled ? 'text-on-primary' : 'text-primary'}`}
      >
        {label}
      </Text>
    </PressableScale>
  );
}

/** The full-width buttons of Settings: tonal for the main action, or outlined. */
function WideButton({
  label,
  onPress,
  outlined,
  disabled,
}: {
  label: string;
  onPress: () => void;
  outlined?: boolean;
  disabled?: boolean;
}) {
  const { rippleColor } = useMaterialTheme();
  return (
    <View className="overflow-hidden rounded-md3-full">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={onPress}
        android_ripple={{ color: rippleColor }}
        className={`h-12 w-full items-center justify-center rounded-md3-full px-5 ${outlined ? 'border border-outline' : 'bg-primary-container'}`}
      >
        <Text
          className={`text-label-large font-medium ${outlined ? 'text-primary' : 'text-on-primary-container'}`}
        >
          {label}
        </Text>
      </Pressable>
    </View>
  );
}

export default function UntaggedScreen() {
  const db = useLibraryDatabase();
  const { colors, rippleColor } = useMaterialTheme();
  const { reloadLibrary } = useMusicLocations();
  const { preferences, updatePreferences } = usePreferences();
  const enabled = preferences.musicBrainzLookup;
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [accepted, setAccepted] = useState<NameDecision[]>([]);
  const [skipped, setSkipped] = useState<NameDecision[]>([]);
  /** Bumped when an answer arrives, from here or from the background. */
  const [version, setVersion] = useState(0);
  useEffect(
    () => subscribeChecks(() => setVersion(current => current + 1)),
    [],
  );
  /** Set while a lookup run is going. Only one runs at a time. */
  const [progress, setProgress] = useState<{ at: number; of: number } | null>(
    null,
  );
  const running = useRef(false);
  const stopped = useRef(false);
  const [unreachable, setUnreachable] = useState(false);
  /** The user's ticks and edits; without one, a match is ticked. */
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const [showHidden, setShowHidden] = useState(false);
  const [snackbar, setSnackbar] = useState<SnackbarMessage | null>(null);

  // Unticked rows stay so: a later answer or visit must not tick them again.
  useEffect(() => {
    void storage.getItem(STORAGE_KEYS.untaggedUnticked).then(json => {
      if (!json) return;
      const saved = (JSON.parse(json) as string[]).map(uri => [uri, false]);
      setTicks(current => ({ ...Object.fromEntries(saved), ...current }));
    });
  }, []);
  const setRowTicks = (uris: string[], value: boolean) => {
    const next = { ...ticks };
    for (const uri of uris) next[uri] = value;
    setTicks(next);
    void storage.setItem(
      STORAGE_KEYS.untaggedUnticked,
      JSON.stringify(Object.keys(next).filter(uri => !next[uri])),
    );
  };
  const [edits, setEdits] = useState<Record<string, Names>>({});
  const [editing, setEditing] = useState<(Names & { uri: string }) | null>(
    null,
  );
  const [isAsking, setIsAsking] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const load = useCallback(async () => {
    const names = await readNames(db);
    setSuggestions(names.suggestions);
    setAccepted(names.accepted);
    setSkipped(names.skipped);
  }, [db]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    stopped.current = false;
    return () => {
      stopped.current = true;
    };
  }, []);

  /**
   * Looks songs up, only when asked and one after another. `finish` also
   * completes names applied earlier.
   */
  const lookUp = async (
    rows: Suggestion[],
    changed: Record<string, Names> = edits,
    finish = false,
  ) => {
    if (running.current) return;
    running.current = true;
    stopped.current = false;
    setUnreachable(false);
    const total =
      rows.length + (finish ? accepted.filter(needsDetails).length : 0);
    let at = 0;
    const step = () => {
      at += 1;
      setProgress({ at: Math.min(at, total), of: total });
    };
    try {
      let failed = await checkRows(
        rows,
        async row => {
          step();
          const edit = changed[row.uri];
          await settle(row.uri, edit ?? row, edit !== undefined);
        },
        () => stopped.current,
      );
      if (finish && !stopped.current) {
        const done = await completeNames(db, () => stopped.current, step);
        failed += done.failed;
        if (done.changed) {
          await reloadLibrary();
          await load();
        }
      }
      setUnreachable(failed > 0);
    } finally {
      running.current = false;
      setProgress(null);
    }
  };

  /** Set once album and cover are known, or known to be missing. */
  const checkOf = (row: Suggestion) => {
    const edit = edits[row.uri];
    return readCheck(row.uri, inputOf(edit ?? row, edit !== undefined));
  };
  const namesFor = (row: Suggestion): Names =>
    checkOf(row) ?? edits[row.uri] ?? row;
  /** A name to apply: one MusicBrainz knows, or one the user typed. */
  const canApply = (row: Suggestion) => {
    const check = checkOf(row);
    return !!check && (check.found || edits[row.uri] != null);
  };
  const isTicked = (row: Suggestion) =>
    canApply(row) && (ticks[row.uri] ?? true);
  const ticked = enabled ? suggestions.filter(isTicked) : [];
  const isChecking = progress !== null;
  const unchecked = enabled ? suggestions.filter(row => !checkOf(row)) : [];
  const pending =
    unchecked.length + (enabled ? accepted.filter(needsDetails).length : 0);
  const showBar =
    isChecking || pending > 0 || (enabled && suggestions.some(canApply));

  const save = async (decisions: NameDecision[]) => {
    setIsSaving(true);
    try {
      await saveNameDecisions(db, decisions);
      await reloadLibrary();
      await load();
    } finally {
      setIsSaving(false);
    }
  };

  const pickable = enabled ? suggestions.filter(canApply) : [];
  const allTicked = pickable.length > 0 && ticked.length === pickable.length;

  const undo = async (uris: string[]) => {
    setIsSaving(true);
    try {
      await undoNameDecisions(db, uris);
      await reloadLibrary();
      await load();
    } finally {
      setIsSaving(false);
    }
  };

  const apply = async () => {
    const uris = ticked.map(row => row.uri);
    await save(
      ticked.flatMap(row => {
        const check = checkOf(row);
        if (!check) return [];
        const { found, ...names } = check;
        return [
          {
            ...names,
            uri: row.uri,
            status: 'accepted' as const,
            edited: edits[row.uri] ? 1 : 0,
          },
        ];
      }),
    );
    setSnackbar({
      id: Date.now(),
      text:
        uris.length === 1 ? '1 name applied' : `${uris.length} names applied`,
      action: { label: 'Undo', onPress: () => void undo(uris) },
    });
  };

  const statusOf = (row: Suggestion) => {
    const check = checkOf(row);
    if (!check) return isChecking ? 'Waiting…' : 'Tap to look up';
    if (!check.found) return 'Not found on MusicBrainz';
    // Compilations and live releases are not taken as a song's album.
    if (!check.album) return 'Found on MusicBrainz · no album of its own';
    const cover = check.artworkUri ? '' : ' · no cover';
    return `Found on MusicBrainz · ${check.album}${cover}`;
  };

  return (
    <View className="flex-1 bg-background">
      <View className="flex-1">
        <FlatList
          data={enabled ? suggestions : []}
          keyExtractor={row => row.uri}
          extraData={[version, progress, ticks, edits]}
          contentContainerStyle={{
            paddingBottom: showBar ? 16 : MINI_PLAYER_CLEARANCE + 16,
          }}
          ListHeaderComponent={
            <View className="gap-3 px-4 py-3">
              {enabled ? (
                <Text className="text-body-medium text-on-surface-variant">
                  The artist and title read from these names are sent to
                  MusicBrainz. Your files are not changed.
                </Text>
              ) : (
                <>
                  <Text className="text-body-medium text-on-surface-variant">
                    To find the right artists, turn on MusicBrainz lookups.
                  </Text>
                  <View className="items-start">
                    <Button
                      label="Turn on"
                      filled
                      onPress={() => setIsAsking(true)}
                    />
                  </View>
                </>
              )}
              {skipped.length > 0 ? (
                <View className="overflow-hidden rounded-md3-lg">
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ expanded: showHidden }}
                    android_ripple={{ color: rippleColor }}
                    onPress={() => setShowHidden(!showHidden)}
                    className="min-h-12 flex-row items-center gap-3"
                  >
                    <Text className="flex-1 text-body-medium text-on-surface-variant">
                      {skipped.length === 1
                        ? '1 song is hidden from suggestions'
                        : `${skipped.length} songs are hidden from suggestions`}
                    </Text>
                    <Text className="px-4 text-label-large font-semibold text-primary">
                      {showHidden ? 'Hide' : 'Show'}
                    </Text>
                  </Pressable>
                </View>
              ) : null}
              {showHidden
                ? skipped.map(row => (
                    <View
                      key={row.uri}
                      className="min-h-14 flex-row items-center gap-2"
                    >
                      <Text className="flex-1 text-body-medium text-on-surface">
                        {row.artist} – {row.title}
                      </Text>
                      <Button
                        label="Suggest again"
                        disabled={isSaving}
                        onPress={() => void undo([row.uri])}
                      />
                    </View>
                  ))
                : null}
              {unreachable ? (
                <Text className="text-body-medium text-error">
                  MusicBrainz is busy, so some songs were not checked. Open this
                  screen again later.
                </Text>
              ) : null}
            </View>
          }
          ListEmptyComponent={
            enabled ? (
              <Text className="px-4 py-6 text-center text-body-large text-on-surface-variant">
                Nothing to review
              </Text>
            ) : undefined
          }
          renderItem={({ item }) => {
            const names = namesFor(item);
            const checked = isTicked(item);
            const ready = checkOf(item) !== undefined;
            const pickable = canApply(item);
            return (
              <View className="min-h-[72px] flex-row items-center">
                <PressableScale
                  accessibilityRole={pickable ? 'checkbox' : 'button'}
                  accessibilityState={
                    pickable
                      ? { checked, disabled: isChecking }
                      : { disabled: isChecking || ready }
                  }
                  // Nothing is picked while answers are still arriving.
                  disabled={isChecking || (ready && !pickable)}
                  accessibilityLabel={`${names.artist}, ${names.title}`}
                  onPress={() => {
                    if (!ready) {
                      void lookUp([item]);
                      return;
                    }
                    setRowTicks([item.uri], !checked);
                  }}
                  android_ripple={{ color: rippleColor }}
                  className={`flex-1 flex-row items-center gap-4 px-4 py-2 ${isChecking ? 'opacity-50' : ''}`}
                >
                  {pickable ? (
                    <SymbolView
                      name={
                        checked
                          ? {
                              ios: 'checkmark.square.fill',
                              android: 'check_box',
                              web: 'check_box',
                            }
                          : {
                              ios: 'square',
                              android: 'check_box_outline_blank',
                              web: 'check_box_outline_blank',
                            }
                      }
                      size={24}
                      tintColor={
                        checked ? colors.primary : colors.onSurfaceVariant
                      }
                    />
                  ) : (
                    // Keeps the names lined up with the rows that have a box.
                    <View className="w-6" />
                  )}
                  <View className="flex-1">
                    <Text className="text-body-large text-on-surface">
                      {names.artist} – {names.title}
                    </Text>
                    <Text
                      numberOfLines={1}
                      className="text-body-small text-on-surface-variant"
                    >
                      {item.fileName}
                    </Text>
                    <Text className="text-body-small text-on-surface-variant">
                      {statusOf(item)}
                    </Text>
                  </View>
                </PressableScale>
                <Button
                  label="Edit"
                  onPress={() =>
                    setEditing({
                      uri: item.uri,
                      artist: names.artist,
                      title: names.title,
                    })
                  }
                />
              </View>
            );
          }}
          ListFooterComponent={
            accepted.length > 0 ? (
              <View className="pt-4">
                <Text className="px-4 text-title-small font-semibold text-primary">
                  Applied
                </Text>
                {accepted.map(row => (
                  <View
                    key={row.uri}
                    className="min-h-14 flex-row items-center gap-2 pl-4"
                  >
                    <Text className="flex-1 text-body-medium text-on-surface">
                      {row.artist} – {row.title}
                    </Text>
                    <Button
                      label="Undo"
                      disabled={isSaving}
                      onPress={() => void undo([row.uri])}
                    />
                  </View>
                ))}
              </View>
            ) : undefined
          }
        />
        <Snackbar
          message={snackbar}
          onDismiss={() => setSnackbar(null)}
          bottom={showBar ? 8 : MINI_PLAYER_CLEARANCE}
        />
      </View>
      {showBar ? (
        // Below the list, not over it, so the last row is never covered.
        <View
          className="gap-2 px-4 pt-2"
          style={{ paddingBottom: MINI_PLAYER_CLEARANCE + 8 }}
        >
          {progress ? (
            <WideButton
              outlined
              label={`Looking up ${progress.at} of ${progress.of} · Stop`}
              onPress={() => {
                stopped.current = true;
              }}
            />
          ) : (
            <>
              {ticked.length > 0 ? (
                <WideButton
                  label={isSaving ? 'Applying…' : `Apply ${ticked.length}`}
                  disabled={isSaving}
                  onPress={() => void apply()}
                />
              ) : null}
              {pending > 0 ? (
                <WideButton
                  label={`Look up ${pending} ${pending === 1 ? 'song' : 'songs'}`}
                  // Apply is the main action once something is ticked.
                  outlined={ticked.length > 0}
                  disabled={isSaving}
                  onPress={() => void lookUp(unchecked, edits, true)}
                />
              ) : null}
              {pickable.length > 0 ? (
                <Button
                  label={allTicked ? 'Select none' : 'Select all'}
                  disabled={isSaving}
                  onPress={() =>
                    setRowTicks(
                      pickable.map(row => row.uri),
                      !allTicked,
                    )
                  }
                />
              ) : null}
            </>
          )}
        </View>
      ) : null}

      <CenteredDialog
        visible={editing !== null}
        title="Edit names"
        onClose={() => setEditing(null)}
      >
        {editing ? (
          <View className="gap-3 px-6 pb-6">
            <TextField
              accessibilityLabel="Artist"
              value={editing.artist}
              onChangeText={artist => setEditing({ ...editing, artist })}
            />
            <TextField
              accessibilityLabel="Title"
              value={editing.title}
              onChangeText={title => setEditing({ ...editing, title })}
            />
            <View className="flex-row flex-wrap justify-end gap-2">
              <Button
                label="Never suggest"
                onPress={() => {
                  const { uri, artist, title } = editing;
                  setEditing(null);
                  void save([{ uri, artist, title, status: 'skipped' }]).then(
                    () =>
                      setSnackbar({
                        id: Date.now(),
                        text: 'Will not be suggested again',
                        action: {
                          label: 'Undo',
                          onPress: () => void undo([uri]),
                        },
                      }),
                  );
                }}
              />
              <Button
                label="Swap"
                onPress={() =>
                  setEditing({
                    ...editing,
                    artist: editing.title,
                    title: editing.artist,
                  })
                }
              />
              <Button
                label="Done"
                filled
                disabled={!editing.artist.trim() || !editing.title.trim()}
                onPress={() => {
                  const next = {
                    ...edits,
                    [editing.uri]: {
                      artist: editing.artist.trim(),
                      title: editing.title.trim(),
                    },
                  };
                  setEdits(next);
                  setRowTicks([editing.uri], true);
                  const row = suggestions.find(one => one.uri === editing.uri);
                  if (row) void lookUp([row], next);
                  setEditing(null);
                }}
              />
            </View>
          </View>
        ) : null}
      </CenteredDialog>

      <ConsentDialog
        visible={isAsking}
        title="Look up names on MusicBrainz?"
        paragraphs={ENGLISH_TITLE_CONSENT_PARAGRAPHS}
        confirmLabel="Turn on"
        onClose={() => setIsAsking(false)}
        onDetails={() => {
          setIsAsking(false);
          router.push('/(settings)/privacy');
        }}
        onConfirm={() => {
          setIsAsking(false);
          void updatePreferences({ musicBrainzLookup: true });
        }}
      />
    </View>
  );
}
