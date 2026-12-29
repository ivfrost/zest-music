import { Platform } from 'react-native';

/**
 * Shared windowing for the long library lists. Only a small band around the
 * viewport stays mounted; new rows render a batch at a time as the scroll
 * moves toward them, instead of keeping ~20 viewports of rows alive per tab.
 */
export const LIBRARY_LIST_PROPS = {
  initialNumToRender: 8,
  maxToRenderPerBatch: 4,
  updateCellsBatchingPeriod: 40,
  windowSize: 3,
  removeClippedSubviews: Platform.OS === 'android',
} as const;
