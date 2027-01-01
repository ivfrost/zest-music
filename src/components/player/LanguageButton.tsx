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
import { ActivityIndicator, Alert, Text } from 'react-native';

import { LanguagePicker } from './LanguagePicker';
import { OverlayButton } from './OverlayButton';
import {
  BRIGHT,
  BUTTON_BACKING,
  BUTTON_INSET,
  TOUCH_INSET,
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
  const [from, to] = label.split(' → ');
  const needsDownload = problem === 'missing-pack';
  // Waiting for a download is not being switched on.
  const lit = on && !needsDownload;
  const ink = lit ? colors.onPrimaryContainer : BRIGHT;
  const offline = !!explaining?.offline && needsDownload;
  const explanation = needsDownload
    ? {
        title: 'Download the language?',
        text: `${downloadMegabytes(translation.missing)} MB from Google’s servers, where Mozilla keeps its models. Your lyrics and titles are translated on this phone, not sent to be translated.`,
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
      // It looks on but cannot do its work: offer what is missing.
      if (needsDownload) {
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
      <OverlayButton
        accessibilityLabel={
          translation.downloading
            ? `Downloading, ${label}`
            : `Translate, ${label}`
        }
        accessibilityHint="Long press to choose languages"
        accessibilityState={{ selected: lit }}
        onPress={press}
        onLongPress={() => setPicking(true)}
        color={lit ? colors.primaryContainer : BUTTON_BACKING}
        dimmed={blocked}
        style={{
          position: 'absolute',
          left: BUTTON_INSET,
          bottom: TOUCH_INSET,
        }}
      >
        <Text
          numberOfLines={1}
          className="text-label-large font-medium"
          style={{ color: ink, includeFontPadding: false }}
        >
          {from}
        </Text>
        {/* The spinner takes the arrow's place, so the pill never grows. */}
        {translation.downloading ? (
          <ActivityIndicator size={20} color={ink} />
        ) : needsDownload ? (
          <SymbolView
            name={{
              ios: 'arrow.down.circle',
              android: 'download',
              web: 'download',
            }}
            size={20}
            tintColor={ink}
          />
        ) : (
          <SymbolView
            name={{
              ios: 'arrow.right',
              android: 'arrow_forward',
              web: 'arrow_forward',
            }}
            size={20}
            tintColor={ink}
          />
        )}
        <Text
          numberOfLines={1}
          className="text-label-large font-medium"
          style={{ color: ink, includeFontPadding: false }}
        >
          {to}
        </Text>
      </OverlayButton>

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
        cancelLabel={needsDownload && on ? 'Turn off' : 'Close'}
        onConfirm={act}
        onClose={() => {
          setExplaining(null);
          if (needsDownload && on) translation.setOn(false);
        }}
      />
      <ConsentDialog
        visible={asking}
        title="Look up names on MusicBrainz?"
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
