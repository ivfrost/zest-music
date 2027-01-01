import { ConsentDialog } from '@/components/ConsentDialog';
import { FavoritesImport } from '@/components/FavoritesImport';
import { MaterialSwitch } from '@/components/MaterialSwitch';
import { PressableScale } from '@/components/PressableScale';
import { Segment, SegmentGroup } from '@/components/SegmentedList';
import { TextField } from '@/components/TextField';
import { ICON_SIZES } from '@/hooks/materialPalette';
import {
  useFavoriteSync,
  useListenBrainzStatus,
} from '@/hooks/useListenBrainz';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import { updateRecommendations } from '@/lib/discover/service';
import { getListenBrainz } from '@/lib/listenbrainz/service';
import { LISTENBRAINZ_CONSENT_PARAGRAPHS } from '@/lib/privacyNotices';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

const LISTENBRAINZ_SETTINGS_URL = 'https://listenbrainz.org/settings/';
/** ListenBrainz accounts are MetaBrainz accounts; deletion is done there. */
const METABRAINZ_PROFILE_URL = 'https://metabrainz.org/profile';

function ActionButton({
  label,
  onPress,
  filled = false,
  danger = false,
  disabled = false,
  icon,
  busy = false,
}: {
  label: string;
  onPress: () => void;
  filled?: boolean;
  /** For actions that cannot be undone. */
  danger?: boolean;
  disabled?: boolean;
  /** Optional leading icon, as Material 3 buttons allow. */
  icon?: SymbolViewProps['name'];
  /** Spins the icon while work is running. */
  busy?: boolean;
}) {
  const { rippleColor, colors } = useMaterialTheme();
  const reducedMotion = useReducedMotion();
  const turn = useSharedValue(0);
  useEffect(() => {
    if (!busy || reducedMotion) return;
    turn.value = withRepeat(
      withTiming(360, { duration: 900, easing: Easing.linear }),
      -1,
    );
    return () => {
      cancelAnimation(turn);
      turn.value = 0;
    };
  }, [busy, reducedMotion, turn]);
  const spin = useAnimatedStyle(() => ({
    transform: [{ rotate: `${turn.value}deg` }],
  }));
  return (
    <View className="overflow-hidden rounded-md3-full">
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled, busy }}
        disabled={disabled}
        onPress={onPress}
        android_ripple={{ color: rippleColor }}
        className={`min-h-12 flex-row items-center justify-center gap-2 rounded-md3-full px-5 ${
          disabled
            ? ''
            : danger
              ? 'bg-error-container'
              : filled
                ? 'bg-primary'
                : 'bg-surface-container-high'
        }`}
      >
        {/* Material 3 disabled: neutral 12% fill and 38% label. */}
        {disabled ? (
          <View
            className="absolute inset-0 rounded-md3-full"
            style={{ backgroundColor: colors.onSurface, opacity: 0.12 }}
          />
        ) : null}
        {icon ? (
          <Animated.View style={[spin, disabled ? { opacity: 0.38 } : null]}>
            <SymbolView
              name={icon}
              size={ICON_SIZES.small}
              tintColor={
                disabled
                  ? colors.onSurface
                  : filled
                    ? colors.onPrimary
                    : colors.primary
              }
            />
          </Animated.View>
        ) : null}
        <Text
          className={`text-label-large font-semibold ${
            disabled
              ? 'text-on-surface'
              : danger
                ? 'text-on-error-container'
                : filled
                  ? 'text-on-primary'
                  : 'text-primary'
          }`}
          style={disabled ? { opacity: 0.38 } : undefined}
        >
          {label}
        </Text>
      </PressableScale>
    </View>
  );
}

export default function ListenBrainzScreen() {
  const { vars: themeVars, colors } = useMaterialTheme();
  const status = useListenBrainzStatus();
  const { favoritesToUpload } = useFavoriteSync();
  const engine = getListenBrainz();
  const [token, setToken] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Set by a successful connect, to offer the import once. */
  const [offerImport, setOfferImport] = useState(false);
  const [cooling, setCooling] = useState(() => (engine?.syncWaitMs() ?? 0) > 0);
  useEffect(() => {
    if (!cooling) return;
    const wait = engine?.syncWaitMs() ?? 0;
    const timer = setTimeout(() => setCooling(false), wait);
    return () => clearTimeout(timer);
  }, [cooling, engine]);

  const connected = Boolean(status?.connected) && !status?.authError;

  const connect = async () => {
    if (!engine) return;
    setConsent(false);
    setBusy(true);
    setError(null);
    const result = await engine.connect(token);
    setBusy(false);
    if (!result.ok) {
      setError(
        result.reason === 'invalid'
          ? 'That token was not accepted.'
          : 'Could not reach ListenBrainz. Try again.',
      );
      return;
    }
    setToken('');
    setOfferImport(true);
    await sync();
  };

  /** Sends new items and anything from before that was never sent. */
  const sync = async () => {
    const sent = engine?.syncNow(favoritesToUpload());
    setCooling(true);
    await sent;
    await updateRecommendations(true);
  };

  const confirmDisconnect = () => {
    Alert.alert(
      'Disconnect ListenBrainz?',
      'The token and anything not yet sent are removed from this device.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Disconnect',
          style: 'destructive',
          onPress: () =>
            void engine
              ?.disconnect()
              .catch(() => console.warn('[ListenBrainz] Disconnect failed')),
        },
      ],
    );
  };

  const waiting = status ? status.pendingListens + status.pendingFavorites : 0;

  return (
    <View style={[themeVars, { flex: 1 }]} className="bg-background">
      <SafeAreaView edges={['bottom']} className="flex-1">
        <ScrollView
          contentContainerClassName="gap-4 px-4 py-4 pb-10"
          keyboardShouldPersistTaps="handled"
        >
          {!engine ? (
            <Text className="text-body-medium text-on-surface-variant">
              ListenBrainz is not available on this device.
            </Text>
          ) : connected ? (
            <>
              <SegmentGroup>
                <Segment className="p-4">
                  <Text className="text-body-large text-on-surface">
                    Connected as {status?.username}
                  </Text>
                  <Text className="mt-1 text-body-medium text-on-surface-variant">
                    {waiting > 0
                      ? `${waiting} waiting to be sent`
                      : 'Everything is sent'}
                  </Text>
                  {waiting > 0 && status && status.lastError !== null ? (
                    <Text className="mt-1 text-body-medium text-on-surface-variant">
                      {status.lastError === 0
                        ? 'Last try: could not reach ListenBrainz.'
                        : `Last try: ListenBrainz answered ${status.lastError}.`}
                    </Text>
                  ) : null}
                  {status && status.unmatchedFavorites > 0 ? (
                    <Text className="mt-1 text-body-medium text-on-surface-variant">
                      {status.unmatchedFavorites} favorites not matched on
                      ListenBrainz yet
                    </Text>
                  ) : null}
                  <View className="mt-3">
                    <ActionButton
                      label={status?.sending ? 'Syncing…' : 'Sync now'}
                      filled
                      icon={{
                        ios: 'arrow.clockwise',
                        android: 'refresh',
                        web: 'refresh',
                      }}
                      busy={status?.sending}
                      disabled={status?.sending || status?.paused || cooling}
                      onPress={() => void sync()}
                    />
                    {!status?.sending && (status?.paused || cooling) ? (
                      <Text
                        accessibilityLiveRegion="polite"
                        className="mt-2 text-center text-body-small text-on-surface-variant"
                      >
                        {status?.paused
                          ? 'Sync is paused. Turn off Pause sync to send.'
                          : 'You can sync again in a minute.'}
                      </Text>
                    ) : null}
                  </View>
                </Segment>
                <Segment className="flex-row items-center gap-4 p-4">
                  <View className="flex-1">
                    <Text className="text-body-large text-on-surface">
                      Pause sync
                    </Text>
                    <Text className="mt-1 text-body-medium text-on-surface-variant">
                      Listens and favorites stay on this device until you
                      resume.
                    </Text>
                  </View>
                  <MaterialSwitch
                    accessibilityLabel="Pause sync"
                    value={status?.paused ?? false}
                    onValueChange={value => engine.setPaused(value)}
                  />
                </Segment>
              </SegmentGroup>

              <FavoritesImport
                offer={offerImport}
                onOffered={() => setOfferImport(false)}
                disabled={status?.paused ?? false}
              />

              <ActionButton
                label="See what was sent"
                onPress={() =>
                  router.push('/(settings)/listenbrainz/sent' as never)
                }
              />
              <ActionButton
                label="Delete account on MetaBrainz"
                danger
                onPress={() => void Linking.openURL(METABRAINZ_PROFILE_URL)}
              />
              <ActionButton label="Disconnect" onPress={confirmDisconnect} />
            </>
          ) : (
            <>
              <Text className="text-body-medium text-on-surface-variant">
                {status?.authError
                  ? 'ListenBrainz no longer accepts your token. Paste a new one. Nothing is sent until then.'
                  : "ListenBrainz is a free, open service that keeps your listening history and stats online, even if you lose this phone.\n\nWhen ListenBrainz has suggestions for you, Zest shows them in Discover, including songs you don't have yet."}
              </Text>
              <TextField
                value={token}
                onChangeText={value => {
                  setToken(value);
                  setError(null);
                }}
                accessibilityLabel="ListenBrainz user token"
                placeholder="User token"
                error={error}
                secure
              />
              <ActionButton
                label={busy ? 'Connecting…' : 'Connect'}
                filled
                disabled={busy || !token.trim()}
                onPress={() => setConsent(true)}
              />
              <ActionButton
                label="Get your token"
                onPress={() => void Linking.openURL(LISTENBRAINZ_SETTINGS_URL)}
              />
              {status?.connected ? (
                <ActionButton label="Disconnect" onPress={confirmDisconnect} />
              ) : null}
            </>
          )}
        </ScrollView>
      </SafeAreaView>

      <ConsentDialog
        visible={consent}
        title="Connect ListenBrainz?"
        paragraphs={LISTENBRAINZ_CONSENT_PARAGRAPHS}
        cancelLabel="Cancel"
        confirmLabel="Connect"
        onClose={() => setConsent(false)}
        onDetails={() => {
          setConsent(false);
          router.push('/(settings)/privacy');
        }}
        onConfirm={() => void connect()}
      />
    </View>
  );
}
