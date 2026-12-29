import { useAudio } from '@/hooks/useAudio';
import { HeaderIconButton } from './HeaderIconButton';

const LOCATE_ICON = {
  ios: 'target',
  android: 'target',
  web: 'target',
} as const;

type LocatePlayingButtonProps = {
  uris: readonly string[];
  onFocus: (index: number, uri: string) => void;
  /** Keeps the button when the track is not in `uris` (caller can change the list). */
  keepWhenMissing?: boolean;
};

export function LocatePlayingButton({
  uris,
  onFocus,
  keepWhenMissing = false,
}: LocatePlayingButtonProps) {
  const { currentUri } = useAudio();
  if (!currentUri) return null;

  const index = uris.indexOf(currentUri);
  if (index < 0 && !keepWhenMissing) return null;

  return (
    <HeaderIconButton
      accessibilityLabel="Go to currently playing song"
      icon={LOCATE_ICON}
      onPress={() => onFocus(index, currentUri)}
    />
  );
}
