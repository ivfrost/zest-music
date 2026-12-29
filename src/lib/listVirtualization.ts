import { Platform } from 'react-native';

/**
 * Shared windowing for the long library lists. Keep two viewports of rows
 * mounted on each side and render up to ten per frame as the scroll moves
 * toward them, so a fling never reaches an unrendered edge while still
 * staying far below FlatList's 21-viewport default.
 */
export const LIBRARY_LIST_PROPS = {
  initialNumToRender: 12,
  maxToRenderPerBatch: 10,
  updateCellsBatchingPeriod: 16,
  windowSize: 5,
  removeClippedSubviews: Platform.OS === 'android',
} as const;
