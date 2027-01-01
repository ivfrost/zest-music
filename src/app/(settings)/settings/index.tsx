import { ConsentDialog } from '@/components/ConsentDialog';
import { FilterDropdown } from '@/components/FilterDropdown';
import { HiddenRecommendations } from '@/components/HiddenRecommendations';
import { LanguagePackList } from '@/components/LanguagePackList';
import { LyricsSettings } from '@/components/LyricsSettings';
import { MaterialSwitch } from '@/components/MaterialSwitch';
import { PressableScale } from '@/components/PressableScale';
import RowSeparator from '@/components/RowSeparator';
import { SupportSection } from '@/components/SupportSection';
import { ICON_SIZES } from '@/hooks/materialPalette';
import { useListenBrainzStatus } from '@/hooks/useListenBrainz';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import useMusicLocations from '@/hooks/useMusicLocation';
import { usePreferences } from '@/hooks/usePreferences';
import {
  effectiveExternalSearchTarget,
  externalSearchTargets,
} from '@/lib/externalSearch';
import {
  ARTIST_IMAGE_CONSENT_PARAGRAPHS,
  DEEZER_CONSENT_PARAGRAPHS,
  ENGLISH_TITLE_CONSENT_PARAGRAPHS,
} from '@/lib/privacyNotices';
import { TRANSLATION_LANGUAGES } from '@/lib/translation/languages';
import type { MusicLocation } from '@/types/musicLocation';
import type { TapBehavior } from '@/types/preferences';
import { pickDirectory } from '@react-native-documents/picker';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { type ReactNode, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const TAP_OPTIONS: { value: TapBehavior; label: string }[] = [
  { value: 'none', label: 'Nothing' },
  { value: 'start-over', label: 'Start over' },
  { value: 'pause', label: 'Pause' },
];

/** Splits a tree URI into the folder name and the storage volume it lives on. */
function folderInfo(uri: string) {
  const treeMarker = '/tree/';
  const treeIndex = uri.indexOf(treeMarker);
  const raw = treeIndex >= 0 ? uri.slice(treeIndex + treeMarker.length) : uri;

  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    // Keep the raw segment when the URI is malformed.
  }

  const segments = decoded.replace(/\/+$/, '').split(/[/:]/);
  const name = segments[segments.length - 1] || decoded;
  const root = decoded.split('/')[0];
  const volume = root.includes(':') ? root.split(':')[0] : null;
  return { name, volume };
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View>
      <Text
        accessibilityRole="header"
        className="mb-2 px-1 text-title-small font-semibold text-primary"
      >
        {title}
      </Text>
      {children}
    </View>
  );
}

function RadioGroup<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const { rippleColor } = useMaterialTheme();
  return (
    <View className="mt-4 flex-row gap-1 rounded-md3-md bg-surface-container-high p-1">
      {options.map(option => {
        const selected = value === option.value;
        return (
          <View key={option.value} className="flex-1">
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              onPress={() => onChange(option.value)}
              android_ripple={{
                color: rippleColor,
                foreground: true,
              }}
              hitSlop={{ top: 2, bottom: 2 }}
              className={`h-11 items-center justify-center overflow-hidden rounded-md3-sm ${
                selected ? 'bg-primary-container' : ''
              }`}
            >
              <Text
                numberOfLines={1}
                className={`text-body-medium font-medium ${
                  selected
                    ? 'text-on-primary-container'
                    : 'text-on-surface-variant'
                }`}
              >
                {option.label}
              </Text>
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

export default function SettingsScreen() {
  const { preferences, updatePreferences } = usePreferences();
  const {
    addLocation,
    isScanning,
    locations,
    refresh,
    removeLocation,
    scanningAction,
    scanningLocationUri,
    scanningSongTitle,
  } = useMusicLocations();
  const {
    colors,
    vars: themeVars,
    rippleColor,
    dividerColor,
  } = useMaterialTheme();
  const listenBrainz = useListenBrainzStatus();
  const [isAdding, setIsAdding] = useState(false);
  const [consentDialog, setConsentDialog] = useState<
    'artist-images' | 'deezer' | 'lookup' | null
  >(null);
  const imagesDisabled = preferences.artistImages === 'off';
  const targetLanguage =
    TRANSLATION_LANGUAGES.find(
      item => item.value === preferences.translationTarget,
    )?.label ?? '';

  const addMusicFolder = async () => {
    setIsAdding(true);
    try {
      const directory = await pickDirectory({ requestLongTermAccess: true });
      if (directory.uri) await addLocation({ uri: directory.uri });
    } catch (error) {
      console.error('Could not select music folder:', error);
    } finally {
      setIsAdding(false);
    }
  };

  const confirmRemoveLocation = (location: MusicLocation, name: string) => {
    const favoritesNote = preferences.forgetFavoritesOnRemoval
      ? 'Favorites for its songs will be forgotten.'
      : 'Favorites for its songs are remembered and restored if you add the folder again.';
    Alert.alert(
      'Remove folder from library?',
      `"${name}" will no longer be scanned and its songs will be removed from the app. The files stay on your device. ${favoritesNote}`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => {
            removeLocation(location).catch(error =>
              console.error('Could not remove music folder:', error),
            );
          },
        },
      ],
    );
  };

  return (
    <View style={[themeVars, { flex: 1 }]} className="bg-background">
      <SafeAreaView edges={['bottom']} className="flex-1">
        <ScrollView contentContainerClassName="px-4 py-4 pb-10">
          <View className="gap-6">
            <Section title="Playback">
              <View className="rounded-md3-xl bg-surface-container p-4">
                <Text className="text-body-large text-on-surface leading-tight">
                  Tapping the current song
                </Text>
                <Text className="mt-1 text-body-medium text-on-surface-variant">
                  Choose what happens when you tap the song that is already
                  playing.
                </Text>
                <RadioGroup
                  options={TAP_OPTIONS}
                  value={preferences.currentPlayingTapBehavior}
                  onChange={value =>
                    void updatePreferences({ currentPlayingTapBehavior: value })
                  }
                />
              </View>
            </Section>

            {Platform.OS === 'web' ? null : (
              <Section title="External search">
                <View className="rounded-md3-xl bg-surface-container p-4">
                  <Text className="text-body-large text-on-surface leading-tight">
                    Search on YouTube
                  </Text>
                  <Text className="mt-1 text-body-medium text-on-surface-variant">
                    App that opens when you search for a song that is not in
                    your library.
                  </Text>
                  <RadioGroup
                    options={externalSearchTargets()}
                    value={effectiveExternalSearchTarget(
                      preferences.externalSearchTarget,
                    )}
                    onChange={value =>
                      void updatePreferences({ externalSearchTarget: value })
                    }
                  />
                </View>
              </Section>
            )}

            {Platform.OS === 'android' ? (
              <Section title="Appearance">
                <View className="overflow-hidden rounded-md3-xl bg-surface-container">
                  <View className="min-h-[72px] flex-row items-center gap-4 px-4 py-2">
                    <View className="flex-1">
                      <Text className="text-body-large text-on-surface">
                        Artwork glow
                      </Text>
                      <Text className="mt-0.5 text-body-medium text-on-surface-variant">
                        A soft halo around the player artwork, in its color
                      </Text>
                    </View>
                    <Switch
                      accessibilityLabel="Artwork glow"
                      value={preferences.artworkGlow}
                      onValueChange={value =>
                        void updatePreferences({ artworkGlow: value })
                      }
                      trackColor={{
                        false: colors.outlineVariant,
                        true: colors.primary,
                      }}
                      thumbColor={
                        preferences.artworkGlow
                          ? colors.onPrimary
                          : colors.outline
                      }
                      ios_backgroundColor={colors.outlineVariant}
                    />
                  </View>
                </View>
              </Section>
            ) : null}

            <Section title="Lists">
              <View className="overflow-hidden rounded-md3-xl bg-surface-container">
                <View className="min-h-[72px] flex-row items-center gap-4 px-4 py-2">
                  <View className="flex-1">
                    <Text className="text-body-large text-on-surface">
                      Show last played time
                    </Text>
                    <Text className="mt-0.5 text-body-medium text-on-surface-variant">
                      Show when each item was last played in Recent lists
                    </Text>
                  </View>
                  <MaterialSwitch
                    accessibilityLabel="Show last played time"
                    value={preferences.showLastPlayedTime}
                    onValueChange={value =>
                      void updatePreferences({ showLastPlayedTime: value })
                    }
                  />
                </View>
              </View>
            </Section>

            <Section title="Lyrics">
              <LyricsSettings />
            </Section>

            {Platform.OS === 'android' ? (
              <Section title="Translation">
                <View className="overflow-hidden rounded-md3-xl bg-surface-container">
                  <View className="min-h-[72px] flex-row items-center gap-4 px-4 py-2">
                    <View className="flex-1">
                      <Text className="text-body-large text-on-surface">
                        Translate into
                      </Text>
                      <Text className="mt-0.5 text-body-medium text-on-surface-variant">
                        Translated on this phone.
                      </Text>
                    </View>
                    <FilterDropdown
                      label={targetLanguage}
                      options={TRANSLATION_LANGUAGES.map(item => item.label)}
                      selectedIndex={TRANSLATION_LANGUAGES.findIndex(
                        item => item.value === preferences.translationTarget,
                      )}
                      onSelect={index => {
                        const item = TRANSLATION_LANGUAGES[index];
                        if (item) {
                          void updatePreferences({
                            translationTarget: item.value,
                          });
                        }
                      }}
                      accessibilityLabel={`Translate into, ${targetLanguage}`}
                    />
                  </View>
                  <RowSeparator dividerColor={dividerColor} />
                  <View className="min-h-[72px] flex-row items-center gap-4 px-4 py-2">
                    <View className="flex-1">
                      <Text className="text-body-large text-on-surface">
                        Look up names on MusicBrainz
                      </Text>
                      <Text className="mt-0.5 text-body-medium text-on-surface-variant">
                        Published titles and names, and the language of lyrics.
                      </Text>
                    </View>
                    <MaterialSwitch
                      accessibilityLabel="Look up names on MusicBrainz"
                      value={preferences.musicBrainzLookup}
                      onValueChange={value => {
                        if (value) {
                          setConsentDialog('lookup');
                          return;
                        }
                        void updatePreferences({ musicBrainzLookup: false });
                      }}
                    />
                  </View>
                  <LanguagePackList dividerColor={dividerColor} />
                </View>
              </Section>
            ) : null}

            <Section title="Artist images">
              <View className="overflow-hidden rounded-md3-xl bg-surface-container">
                <View className="min-h-[72px] flex-row items-center gap-4 px-4 py-2">
                  <View className="flex-1">
                    <Text className="text-body-large text-on-surface">
                      Show artist images
                    </Text>
                    <Text className="mt-0.5 text-body-medium text-on-surface-variant">
                      Off by default. Looks up portraits online.
                    </Text>
                  </View>
                  <MaterialSwitch
                    accessibilityLabel="Show artist images"
                    value={!imagesDisabled}
                    onValueChange={value => {
                      if (value) {
                        setConsentDialog('artist-images');
                        return;
                      }
                      void updatePreferences({
                        artistImages: 'off',
                        artistImageDeezerFallback: false,
                      });
                    }}
                  />
                </View>
                <RowSeparator dividerColor={dividerColor} />
                <View
                  className="min-h-[72px] flex-row items-center gap-4 px-4 py-2"
                  style={{ opacity: imagesDisabled ? 0.4 : 1 }}
                >
                  <View className="flex-1">
                    <Text className="text-body-large text-on-surface">
                      Deezer fallback
                    </Text>
                    <Text className="mt-0.5 text-body-medium text-on-surface-variant">
                      Separate opt-in. Sends artist names to Deezer.
                    </Text>
                  </View>
                  <MaterialSwitch
                    accessibilityLabel="Look up missing artists on Deezer"
                    disabled={imagesDisabled}
                    value={
                      !imagesDisabled && preferences.artistImageDeezerFallback
                    }
                    onValueChange={value => {
                      if (value) {
                        setConsentDialog('deezer');
                        return;
                      }
                      void updatePreferences({
                        artistImageDeezerFallback: false,
                      });
                    }}
                  />
                </View>
              </View>
            </Section>

            <Section title="Library">
              <View className="overflow-hidden rounded-md3-xl bg-surface-container">
                {locations.map((location, index) => {
                  const { name, volume } = folderInfo(location.uri);
                  const isScanningThis =
                    isScanning && scanningLocationUri === location.uri;
                  return (
                    <View key={location.uri}>
                      {index > 0 ? (
                        <RowSeparator
                          dividerColor={dividerColor}
                          insetStart={88}
                        />
                      ) : null}
                      <View className="min-h-[72px] flex-row items-center gap-4 px-4 py-2">
                        <View className="h-14 w-14 items-center justify-center rounded-md3-md bg-surface-variant">
                          <SymbolView
                            name={{
                              ios: 'folder',
                              android: 'folder',
                              web: 'folder',
                            }}
                            size={ICON_SIZES.large}
                            tintColor={colors.onSurfaceVariant}
                          />
                        </View>
                        <View className="flex-1">
                          <Text
                            numberOfLines={1}
                            className="text-body-large text-on-surface"
                          >
                            {name}
                          </Text>
                          {isScanningThis ? (
                            <Text
                              numberOfLines={1}
                              className="mt-0.5 text-body-medium text-on-surface-variant"
                            >
                              {scanningSongTitle ??
                                (scanningAction === 'remove'
                                  ? 'Removing…'
                                  : 'Scanning…')}
                            </Text>
                          ) : volume ? (
                            <Text
                              numberOfLines={1}
                              className="mt-0.5 text-body-medium text-on-surface-variant"
                            >
                              {`${volume.charAt(0).toUpperCase()}${volume.slice(1)} storage`}
                            </Text>
                          ) : null}
                        </View>
                        {isScanningThis ? (
                          <View className="h-12 w-12 items-center justify-center">
                            <ActivityIndicator
                              size="small"
                              color={colors.onSurfaceVariant}
                            />
                          </View>
                        ) : (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Remove ${name}`}
                            android_ripple={{
                              color: rippleColor,
                              foreground: true,
                            }}
                            style={({ pressed }) =>
                              pressed ? { opacity: 0.7 } : undefined
                            }
                            onPress={() =>
                              confirmRemoveLocation(location, name)
                            }
                            className="h-12 w-12 items-center justify-center overflow-hidden rounded-md3-full"
                          >
                            <SymbolView
                              name={{
                                ios: 'trash',
                                android: 'delete',
                                web: 'delete',
                              }}
                              size={ICON_SIZES.medium}
                              tintColor={colors.onSurfaceVariant}
                            />
                          </Pressable>
                        )}
                      </View>
                    </View>
                  );
                })}

                {locations.length === 0 ? (
                  <>
                    <Text className="px-4 py-3 text-body-medium text-on-surface-variant">
                      No folders added yet
                    </Text>
                  </>
                ) : null}
              </View>

              <View className="mt-3 overflow-hidden rounded-md3-full">
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Add music folder"
                  disabled={isAdding}
                  onPress={() => void addMusicFolder()}
                  android_ripple={{ color: rippleColor }}
                  className="h-12 w-full flex-row items-center justify-center gap-2 rounded-md3-full bg-primary-container px-5"
                >
                  <SymbolView
                    name={{
                      ios: 'folder.badge.plus',
                      android: 'create_new_folder',
                      web: 'create_new_folder',
                    }}
                    size={ICON_SIZES.medium}
                    tintColor={colors.onPrimaryContainer}
                  />
                  <Text className="text-label-large font-medium text-on-primary-container">
                    {isAdding ? 'Opening folder picker…' : 'Add music folder'}
                  </Text>
                </Pressable>
              </View>

              {locations.length > 0 ? (
                <View className="mt-3 overflow-hidden rounded-md3-full">
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Rescan library"
                    disabled={isScanning}
                    onPress={() => void refresh()}
                    android_ripple={{ color: rippleColor }}
                    className="h-12 w-full flex-row items-center justify-center gap-2 rounded-md3-full border border-outline px-5"
                  >
                    {isScanning ? (
                      <ActivityIndicator size="small" color={colors.primary} />
                    ) : (
                      <SymbolView
                        name={{
                          ios: 'arrow.clockwise',
                          android: 'refresh',
                          web: 'refresh',
                        }}
                        size={ICON_SIZES.medium}
                        tintColor={colors.primary}
                      />
                    )}
                    <Text className="text-label-large font-medium text-primary">
                      {isScanning ? 'Scanning…' : 'Rescan library'}
                    </Text>
                  </Pressable>
                </View>
              ) : null}
            </Section>

            <HiddenRecommendations />

            <Section title="Untagged songs">
              <View className="overflow-hidden rounded-md3-xl bg-surface-container">
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel="Review untagged songs"
                  onPress={() => router.push('/(settings)/untagged')}
                  android_ripple={{ color: rippleColor }}
                  className="min-h-[72px] justify-center px-4 py-2"
                >
                  <Text className="text-body-large text-on-surface">
                    Review untagged songs
                  </Text>
                  <Text className="mt-0.5 text-body-medium text-on-surface-variant">
                    Find artists for songs named “Artist - Title”
                  </Text>
                </PressableScale>
              </View>
            </Section>

            <Section title="Removed songs">
              <View className="overflow-hidden rounded-md3-xl bg-surface-container">
                <View className="min-h-[72px] flex-row items-center gap-4 px-4 py-2">
                  <View className="flex-1">
                    <Text className="text-body-large text-on-surface">
                      Forget favorites of removed songs
                    </Text>
                    <Text className="mt-0.5 text-body-medium text-on-surface-variant">
                      Off: favorites return if you add the songs again. On: they
                      are forgotten.
                    </Text>
                  </View>
                  <MaterialSwitch
                    accessibilityLabel="Forget favorites of removed songs"
                    value={preferences.forgetFavoritesOnRemoval}
                    onValueChange={value =>
                      void updatePreferences({
                        forgetFavoritesOnRemoval: value,
                      })
                    }
                  />
                </View>
              </View>
            </Section>

            <Section title="ListenBrainz">
              <View className="overflow-hidden rounded-md3-xl bg-surface-container">
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Open ListenBrainz settings"
                  onPress={() => router.push('/(settings)/listenbrainz')}
                  android_ripple={{ color: rippleColor, foreground: true }}
                  style={({ pressed }) =>
                    pressed ? { opacity: 0.7 } : undefined
                  }
                  className="min-h-[72px] flex-row items-center gap-4 px-4 py-2"
                >
                  <View className="flex-1">
                    <Text className="text-body-large text-on-surface">
                      ListenBrainz
                    </Text>
                    <Text className="mt-0.5 text-body-medium text-on-surface-variant">
                      {!listenBrainz?.connected
                        ? 'Off'
                        : listenBrainz.authError
                          ? 'Sign-in problem'
                          : listenBrainz.paused
                            ? 'Paused'
                            : `Connected as ${listenBrainz.username}`}
                    </Text>
                  </View>
                  <SymbolView
                    name={{
                      ios: 'chevron.right',
                      android: 'chevron_right',
                      web: 'chevron_right',
                    }}
                    size={ICON_SIZES.medium}
                    tintColor={colors.onSurfaceVariant}
                  />
                </Pressable>
              </View>
            </Section>

            <Section title="Privacy">
              <View className="overflow-hidden rounded-md3-xl bg-surface-container">
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Open privacy information"
                  onPress={() => router.push('/(settings)/privacy')}
                  android_ripple={{ color: rippleColor, foreground: true }}
                  style={({ pressed }) =>
                    pressed ? { opacity: 0.7 } : undefined
                  }
                  className="min-h-[72px] flex-row items-center gap-4 px-4 py-2"
                >
                  <View className="flex-1">
                    <Text className="text-body-large text-on-surface">
                      Privacy
                    </Text>
                    <Text className="mt-0.5 text-body-medium text-on-surface-variant">
                      What is stored and what is sent
                    </Text>
                  </View>
                  <SymbolView
                    name={{
                      ios: 'chevron.right',
                      android: 'chevron_right',
                      web: 'chevron_right',
                    }}
                    size={ICON_SIZES.medium}
                    tintColor={colors.onSurfaceVariant}
                  />
                </Pressable>
              </View>
            </Section>

            <Section title="Support Zest">
              <SupportSection />
            </Section>
          </View>
        </ScrollView>
      </SafeAreaView>

      <ConsentDialog
        visible={consentDialog === 'artist-images'}
        title="Turn on artist images?"
        paragraphs={ARTIST_IMAGE_CONSENT_PARAGRAPHS}
        confirmLabel="Turn on"
        onClose={() => setConsentDialog(null)}
        onDetails={() => {
          setConsentDialog(null);
          router.push('/(settings)/privacy');
        }}
        onConfirm={() => {
          setConsentDialog(null);
          void updatePreferences({
            artistImages: 'wikimedia',
            artistImagesPrivacyMigrated: true,
          });
        }}
      />
      <ConsentDialog
        visible={consentDialog === 'lookup'}
        title="Look up names on MusicBrainz?"
        paragraphs={ENGLISH_TITLE_CONSENT_PARAGRAPHS}
        confirmLabel="Turn on"
        onClose={() => setConsentDialog(null)}
        onDetails={() => {
          setConsentDialog(null);
          router.push('/(settings)/privacy');
        }}
        onConfirm={() => {
          setConsentDialog(null);
          void updatePreferences({ musicBrainzLookup: true });
        }}
      />
      <ConsentDialog
        visible={consentDialog === 'deezer'}
        title="Turn on Deezer?"
        paragraphs={DEEZER_CONSENT_PARAGRAPHS}
        confirmLabel="Turn on Deezer"
        onClose={() => setConsentDialog(null)}
        onDetails={() => {
          setConsentDialog(null);
          router.push('/(settings)/privacy');
        }}
        onConfirm={() => {
          setConsentDialog(null);
          void updatePreferences({
            artistImagesPrivacyMigrated: true,
            artistImageDeezerFallback: true,
          });
        }}
      />
    </View>
  );
}
