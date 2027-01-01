import { Segment } from '@/components/SegmentedList';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import { TRANSLATION_LANGUAGES } from '@/lib/translation/languages';
import { downloadMegabytes } from '@/lib/translation/models';
import { removePack, useLanguagePacks } from '@/lib/translation/packs';
import { SymbolView } from 'expo-symbols';
import { Pressable, Text, View } from 'react-native';

const nameOf = (code: string) =>
  TRANSLATION_LANGUAGES.find(language => language.value === code)?.label ??
  code;

/** Rows for the downloaded translation languages, each removable. */
export function LanguagePackList() {
  const { installed } = useLanguagePacks();
  const { colors } = useMaterialTheme();
  return installed.map(pair => {
    const [from = pair, to = ''] = pair.split('-').map(nameOf);
    const label = `${from} to ${to}`;
    return (
      <Segment
        key={pair}
        className="min-h-[72px] flex-row items-center gap-4 px-4 py-2"
      >
        <View className="flex-1">
          <View
            accessible
            accessibilityLabel={label}
            className="flex-row items-center gap-1.5"
          >
            <Text className="text-body-large text-on-surface">{from}</Text>
            <SymbolView
              name={{
                ios: 'arrow.right',
                android: 'arrow_forward',
                web: 'arrow_forward',
              }}
              size={16}
              tintColor={colors.onSurface}
            />
            <Text className="text-body-large text-on-surface">{to}</Text>
          </View>
          <Text className="mt-0.5 text-body-medium text-on-surface-variant">
            {`${downloadMegabytes([pair])} MB download`}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Remove ${label}`}
          hitSlop={14}
          onPress={() => void removePack(pair)}
        >
          <Text className="text-label-large text-primary">Remove</Text>
        </Pressable>
      </Segment>
    );
  });
}
