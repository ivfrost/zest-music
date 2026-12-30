import { describe, expect, it, vi } from 'vitest';

vi.mock('expo-modules-core', () => ({
  requireNativeModule: () => {
    throw new Error('Module not found');
  },
}));

vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
}));

describe('private storage fallback', () => {
  it('returns null instead of a cache or backed-up directory when unavailable', async () => {
    const { getPrivateDirectory } = await import(
      '../../modules/private-storage/src/PrivateStorage'
    );
    expect(getPrivateDirectory()).toBeNull();
  });
});
