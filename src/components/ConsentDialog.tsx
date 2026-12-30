import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import { ScrollView, Text, View } from 'react-native';
import { CenteredDialog } from './CenteredDialog';
import { PressableScale } from './PressableScale';

type ConsentDialogProps = {
  visible: boolean;
  title: string;
  paragraphs: readonly string[];
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onClose: () => void;
  onDetails?: () => void;
};

/** Short explanation with an explicit opt-in action. Never pre-enabled. */
export function ConsentDialog({
  visible,
  title,
  paragraphs,
  confirmLabel,
  cancelLabel = 'Not now',
  onConfirm,
  onClose,
  onDetails,
}: ConsentDialogProps) {
  const { rippleColor } = useMaterialTheme();

  return (
    <CenteredDialog visible={visible} title={title} onClose={onClose}>
      <View className="pb-6">
        <ScrollView
          className="px-6"
          contentContainerStyle={{ gap: 12 }}
          style={{ flexShrink: 1 }}
        >
          {paragraphs.map(paragraph => (
            <Text
              key={paragraph}
              className="text-body-medium text-on-surface-variant"
            >
              {paragraph}
            </Text>
          ))}
        </ScrollView>

        {onDetails ? (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="Details"
            onPress={onDetails}
            android_ripple={{ color: rippleColor, borderless: true }}
            className="mt-2 min-h-12 items-center justify-center self-start rounded-md3-full px-6"
          >
            <Text className="text-label-large font-semibold text-primary">
              Details
            </Text>
          </PressableScale>
        ) : null}

        <View className="mt-3 flex-row justify-end gap-2 px-6">
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={cancelLabel}
            onPress={onClose}
            android_ripple={{ color: rippleColor, borderless: true }}
            className="min-h-12 items-center justify-center rounded-md3-full px-4"
          >
            <Text className="text-label-large font-semibold text-primary">
              {cancelLabel}
            </Text>
          </PressableScale>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={confirmLabel}
            onPress={onConfirm}
            android_ripple={{ color: rippleColor }}
            className="min-h-12 items-center justify-center overflow-hidden rounded-md3-full bg-primary px-5"
          >
            <Text className="text-label-large font-semibold text-on-primary">
              {confirmLabel}
            </Text>
          </PressableScale>
        </View>
      </View>
    </CenteredDialog>
  );
}
