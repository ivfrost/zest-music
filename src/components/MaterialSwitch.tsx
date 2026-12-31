import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import { Switch as ComposeSwitch, Host } from '@expo/ui/jetpack-compose';
import { semantics } from '@expo/ui/jetpack-compose/modifiers';
import { Platform, Switch } from 'react-native';

type MaterialSwitchProps = {
  accessibilityLabel: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
};

/** The Material 3 switch in the app's colors. */
export function MaterialSwitch({
  accessibilityLabel,
  value,
  onValueChange,
  disabled = false,
}: MaterialSwitchProps) {
  const { colors } = useMaterialTheme();

  if (Platform.OS !== 'android') {
    return (
      <Switch
        accessibilityLabel={accessibilityLabel}
        value={value}
        disabled={disabled}
        onValueChange={onValueChange}
        trackColor={{ false: colors.outlineVariant, true: colors.primary }}
      />
    );
  }

  return (
    <Host matchContents>
      <ComposeSwitch
        value={value}
        enabled={!disabled}
        onCheckedChange={onValueChange}
        modifiers={[semantics({ contentDescription: accessibilityLabel })]}
        colors={{
          checkedThumbColor: colors.onPrimary,
          checkedTrackColor: colors.primary,
          checkedBorderColor: colors.primary,
          uncheckedThumbColor: colors.outline,
          uncheckedTrackColor: colors.surfaceContainerHighest,
          uncheckedBorderColor: colors.outline,
        }}
      />
    </Host>
  );
}
