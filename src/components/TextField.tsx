import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';

type TextFieldProps = {
  value: string;
  onChangeText: (text: string) => void;
  accessibilityLabel: string;
  placeholder?: string;
  autoFocus?: boolean;
  maxLength?: number;
  returnKeyType?: 'done' | 'search';
  onSubmitEditing?: () => void;
  error?: string | null;
  /** Masks a secret and keeps it out of keyboard suggestions. */
  secure?: boolean;
};

export function TextField({
  value,
  onChangeText,
  accessibilityLabel,
  placeholder,
  autoFocus,
  maxLength,
  returnKeyType,
  onSubmitEditing,
  error,
  secure = false,
}: TextFieldProps) {
  const { colors } = useMaterialTheme();
  const [focused, setFocused] = useState(false);

  return (
    <View>
      <View
        className="min-h-[52px] justify-center rounded-md3-lg bg-surface-container"
        style={{
          borderWidth: focused ? 2 : 1,
          paddingHorizontal: focused ? 15 : 16,
          borderColor: focused ? colors.primary : colors.outlineVariant,
        }}
      >
        <TextInput
          value={value}
          secureTextEntry={secure}
          autoCorrect={!secure}
          autoCapitalize={secure ? 'none' : undefined}
          onChangeText={onChangeText}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          accessibilityLabel={accessibilityLabel}
          placeholder={placeholder}
          placeholderTextColor={colors.onSurfaceVariant}
          selectionColor={colors.primary}
          autoFocus={autoFocus}
          maxLength={maxLength}
          returnKeyType={returnKeyType}
          onSubmitEditing={onSubmitEditing}
          className="py-3 text-body-large"
          style={{ color: colors.onSurface }}
        />
      </View>
      {error ? (
        <Text className="mt-2 text-body-medium text-error">{error}</Text>
      ) : null}
    </View>
  );
}
