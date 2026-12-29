import type { ComponentProps, ReactNode } from 'react';
import { Row } from './Row';

type ArtistRowProps = {
  name: string;
  subtitle?: string;
  artworkUri?: string | null;
  onPress: () => void;
  onLongPress?: () => void;
  iconColor: string;
  rippleColor: string;
  trailing?: ReactNode;
  onLayout?: ComponentProps<typeof Row>['onLayout'];
};

export function ArtistRow({
  name,
  subtitle,
  artworkUri,
  onPress,
  onLongPress,
  iconColor,
  rippleColor,
  trailing,
  onLayout,
}: ArtistRowProps) {
  return (
    <Row
      dense
      title={name}
      subtitle={subtitle}
      artworkUri={artworkUri}
      icon={{ ios: 'music.mic', android: 'person', web: 'person' }}
      onPress={onPress}
      onLongPress={onLongPress}
      iconColor={iconColor}
      rippleColor={rippleColor}
      trailing={trailing}
      showChevron
      onLayout={onLayout}
    />
  );
}
