import RowSeparator from '@/components/RowSeparator';
import { TRANSLATION_LANGUAGES } from '@/lib/translation/languages';
import { downloadMegabytes } from '@/lib/translation/models';
import { removePack, useLanguagePacks } from '@/lib/translation/packs';
import { Fragment } from 'react';
import { Pressable, Text, View } from 'react-native';

const nameOf = (code: string) =>
  TRANSLATION_LANGUAGES.find(language => language.value === code)?.label ??
  code;

/** Rows for the downloaded translation languages, each removable. */
export function LanguagePackList({
  dividerColor,
}: {
  dividerColor?: string;
}) {
  const { installed } = useLanguagePacks();
  return installed.map(pair => {
    const label = pair.split('-').map(nameOf).join(' → ');
    return (
      <Fragment key={pair}>
        <RowSeparator dividerColor={dividerColor} />
        <View className="min-h-[72px] flex-row items-center gap-4 px-4 py-2">
          <View className="flex-1">
            <Text className="text-body-large text-on-surface">{label}</Text>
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
        </View>
      </Fragment>
    );
  });
}
