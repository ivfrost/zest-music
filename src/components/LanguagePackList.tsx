import { TRANSLATION_LANGUAGES } from '@/lib/translation/languages';
import { downloadMegabytes } from '@/lib/translation/models';
import { removePack, useLanguagePacks } from '@/lib/translation/packs';
import { Pressable, Text, View } from 'react-native';

const nameOf = (code: string) =>
  TRANSLATION_LANGUAGES.find(language => language.value === code)?.label ??
  code;

/** The downloaded translation languages, each removable. */
export function LanguagePackList() {
  const { installed } = useLanguagePacks();
  if (installed.length === 0) return null;

  return (
    <View className="mt-2 rounded-md3-xl bg-surface-container px-4 py-2">
      {installed.map(pair => {
        const label = pair.split('-').map(nameOf).join(' → ');
        return (
          <View key={pair} className="min-h-[56px] flex-row items-center gap-4">
            <View className="flex-1">
              <Text className="text-body-large text-on-surface">{label}</Text>
              <Text className="text-body-medium text-on-surface-variant">
                {`${downloadMegabytes([pair])} MB download`}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Remove ${label}`}
              hitSlop={12}
              onPress={() => void removePack(pair)}
            >
              <Text className="text-label-large text-primary">Remove</Text>
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}
