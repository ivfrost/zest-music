import { CenteredDialog } from '@/components/CenteredDialog';
import { FilterDropdown } from '@/components/FilterDropdown';
import type { SongTranslation } from '@/hooks/useSongTranslation';
import { TRANSLATION_LANGUAGES } from '@/lib/translation/languages';
import { Text, View } from 'react-native';

const AUTO = { value: '', label: 'Automatic' };

function Choice({
  heading,
  options,
  selected,
  onSelect,
}: {
  heading: string;
  options: readonly { value: string; label: string }[];
  selected: string;
  onSelect: (value: string) => void;
}) {
  const index = options.findIndex(option => option.value === selected);
  const label = options[index]?.label ?? '';
  return (
    <View className="min-h-12 flex-row items-center justify-between gap-3">
      <Text className="shrink text-body-large text-on-surface">{heading}</Text>
      <FilterDropdown
        label={label}
        options={options.map(option => option.label)}
        selectedIndex={index}
        onSelect={next => {
          const option = options[next];
          if (option) onSelect(option.value);
        }}
        accessibilityLabel={`${heading}, ${label}`}
      />
    </View>
  );
}

/** Corrects this song's language, or changes what songs are translated into. */
export function LanguagePicker({
  visible,
  translation,
  onClose,
}: {
  visible: boolean;
  translation: SongTranslation;
  onClose: () => void;
}) {
  return (
    <CenteredDialog visible={visible} title="Languages" onClose={onClose}>
      <View className="gap-2 px-6 pb-6">
        <Choice
          heading="This song is in"
          options={[AUTO, ...TRANSLATION_LANGUAGES]}
          selected={translation.chosen ?? ''}
          onSelect={value => {
            translation.chooseSource(value || null);
            onClose();
          }}
        />
        <Choice
          heading="Translate into"
          options={TRANSLATION_LANGUAGES}
          selected={translation.target}
          onSelect={value => {
            translation.chooseTarget(value);
            onClose();
          }}
        />
      </View>
    </CenteredDialog>
  );
}
