import { describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({
  calls: 0,
  onAppState: (_state: string) => {},
}));

vi.mock('expo-router', () => ({
  Color: {
    android: {
      dynamic: new Proxy(
        {},
        {
          get: () => {
            native.calls += 1;
            return '#000000';
          },
        },
      ),
    },
  },
}));
vi.mock('nativewind', () => ({ vars: (value: object) => value }));
vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
  useColorScheme: () => 'light',
  AppState: {
    addEventListener: (_type: string, listener: (state: string) => void) => {
      native.onAppState = listener;
    },
  },
}));

const { useMaterialTheme } = await import('./useMaterialTheme');

// Each dynamic color is a synchronous native call, and every list row reads the
// theme while it mounts.
describe('useMaterialTheme', () => {
  it('resolves the native colors once, not once per row', () => {
    const first = useMaterialTheme();
    const resolved = native.calls;

    for (let row = 0; row < 20; row += 1) useMaterialTheme();

    expect(native.calls).toBe(resolved);
    expect(useMaterialTheme()).toBe(first);
  });

  it('resolves them again after the app was in the background', () => {
    useMaterialTheme();
    const resolved = native.calls;

    native.onAppState('background');
    useMaterialTheme();

    expect(native.calls).toBeGreaterThan(resolved);
  });
});
