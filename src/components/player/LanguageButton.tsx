import { ConsentDialog } from '@/components/ConsentDialog';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import type {
  SongTranslation,
  TranslationProblem,
} from '@/hooks/useSongTranslation';
import { ENGLISH_TITLE_CONSENT_PARAGRAPHS } from '@/lib/privacyNotices';
import { downloadMegabytes } from '@/lib/translation/models';
import { getNetworkStateAsync } from 'expo-network';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Text, View } from 'react-native';

import { LanguagePicker } from './LanguagePicker';
import {
  BRIGHT,
  BUTTON_BACKING,
  BUTTON_INSET,
  BUTTON_SIZE,
  PRESSED,
} from './overlayButtons';

const EXPLANATIONS: Record<
  Exclude<TranslationProblem, 'missing-pack'>,
  { title: string; text: string; action: string }
> = {
  unsupported: {
    title: 'Translation not available',
    text: 'Translating on the phone needs Android 9 or newer and a 64-bit ARM processor.',
    action: 'OK',
  },
  'no-model': {
    title: 'No model for this language',
    text: 'There is no translation model for this language pair. Long press the button to choose other languages.',
    action: 'OK',
  },
  detect: {
    title: 'Language not recognized',
    text: 'Long press the button and choose the song’s language.',
    action: 'OK',
  },
  failed: {
    title: 'Translation failed',
    text: 'The model on this phone did not answer.',
    action: 'Try again',
  },
};

/** Bottom-left of the artwork: switches the title and lyrics to the target. */
export function LanguageButton({
  translation,
  onLeave,
}: {
  translation: SongTranslation;
  /** Closes the player, which would otherwise take Back on the next screen. */
  onLeave: () => void;
}) {
  const { colors } = useMaterialTheme();
  const [explaining, setExplaining] = useState<{ offline: boolean } | null>(
    null,
  );
  const [asking, setAsking] = useState(false);
  const [picking, setPicking] = useState(false);
  const { problem, blocked, on, label } = translation;
  const ink = on ? colors.onPrimaryContainer : BRIGHT;
  const [from, to] = label.split(' → ');
  const needsDownload = problem === 'missing-pack';
  const offline = !!explaining?.offline && needsDownload;
  const explanation = needsDownload
    ? {
        title: 'Download the language?',
        text: `${downloadMegabytes(translation.missing)} MB from Google’s servers, where Mozilla keeps its models. Your lyrics and titles are translated on this phone and never sent.`,
        action: 'Download',
      }
    : problem
      ? EXPLANATIONS[problem]
      : null;

  const explain = () =>
    void getNetworkStateAsync()
      .then(state => setExplaining({ offline: state.isConnected === false }))
      .catch(() => setExplaining({ offline: false }));

  const press = () => {
    if (translation.downloading) return;
    // Marked as already in the target: only the picker can change that.
    if (translation.chosen === translation.target) {
      setPicking(true);
      return;
    }
    if (on) {
      const shown =
        translation.title ||
        translation.lyrics ||
        translation.albumTitle ||
        Object.keys(translation.artistNames).length > 0;
      // Nothing to turn off: offer what is missing instead.
      if (needsDownload && !shown) {
        explain();
        return;
      }
      translation.setOn(false);
      return;
    }
    // With a MusicBrainz title to ask for, a model may not matter.
    if (translation.wantsLookupConsent) {
      setAsking(true);
      translation.setOn(true);
    } else if (blocked) {
      explain();
    } else {
      translation.setOn(true);
      // Say why something stays as it is.
      if (
        problem &&
        (translation.hasLyrics ||
          (needsDownload && !translation.hasPublishedTitle))
      ) {
        explain();
      }
    }
  };

  const act = () => {
    setExplaining(null);
    if (offline) return;
    if (needsDownload) {
      translation.setOn(true);
      translation
        .download()
        .catch(() =>
          Alert.alert(
            'Download failed',
            'Check the connection and tap the button to try again.',
          ),
        );
    } else if (problem === 'failed') translation.retry();
  };

  return (
    <>
      <View
        className="overflow-hidden"
        style={{
          position: 'absolute',
          left: BUTTON_INSET,
          bottom: BUTTON_INSET,
          borderRadius: BUTTON_SIZE / 2,
          backgroundColor: on ? colors.primaryContainer : BUTTON_BACKING,
          opacity: blocked ? 0.5 : 1,
        }}
      >
        {/* Plain styles only: class names beside them are lost. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Translate, ${label}`}
          accessibilityHint="Long press to choose languages"
          accessibilityState={{ selected: on }}
          onPress={press}
          onLongPress={() => setPicking(true)}
          android_ripple={{ color: PRESSED }}
          style={{
            height: BUTTON_SIZE,
            paddingHorizontal: 16,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
          }}
        >
          {translation.downloading ? (
            <>
              <ActivityIndicator size={16} color={ink} />
              <Text
                numberOfLines={1}
                className="text-body-medium font-medium"
                style={{ color: ink }}
              >
                Downloading
              </Text>
            </>
          ) : (
            <>
              <Text
                numberOfLines={1}
                className="text-body-medium font-medium"
                style={{ color: ink }}
              >
                {from}
              </Text>
              <SymbolView
                name={{
                  ios: 'arrow.right',
                  android: 'arrow_forward',
                  web: 'arrow_forward',
                }}
                size={16}
                tintColor={ink}
              />
              <Text
                numberOfLines={1}
                className="text-body-medium font-medium"
                style={{ color: ink }}
              >
                {to}
              </Text>
            </>
          )}
        </Pressable>
      </View>

      <LanguagePicker
        visible={picking}
        translation={translation}
        onClose={() => setPicking(false)}
      />
      <ConsentDialog
        visible={!!explaining && !!explanation}
        title={explanation?.title ?? ''}
        paragraphs={[
          explanation?.text ?? '',
          ...(offline ? ['Connect to the internet to download it.'] : []),
        ]}
        confirmLabel={offline ? 'OK' : (explanation?.action ?? 'OK')}
        cancelLabel="Close"
        onConfirm={act}
        onClose={() => setExplaining(null)}
      />
      <ConsentDialog
        visible={asking}
        title="Look up English titles?"
        paragraphs={ENGLISH_TITLE_CONSENT_PARAGRAPHS}
        confirmLabel="Look up"
        onConfirm={() => {
          setAsking(false);
          translation.allowLookup();
        }}
        onClose={() => setAsking(false)}
        onDetails={() => {
          setAsking(false);
          onLeave();
          router.push('/(settings)/privacy');
        }}
      />
    </>
  );
}
