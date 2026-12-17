import { describe, expect, test } from 'bun:test';
import {
  clearNonAuthErpCaches,
  installClientApiGuardian,
  isBenignBrowserNoise,
  isChunkLoadFailureMessage,
  sanitizeCorruptedBrowserCaches,
  shouldAllowAutoReload,
  type StorageLike,
} from './client-self-heal';
import { SVA_STORAGE_KEYS } from './erp-persistence';

function createMockStorage(initial: Record<string, string> = {}): StorageLike & { data: Record<string, string> } {
  const data: Record<string, string> = { ...initial };
  return {
    data,
    getItem: (k: string) => (k in data ? data[k] : null),
    setItem: (k: string, v: string) => {
      data[k] = v;
    },
    removeItem: (k: string) => {
      delete data[k];
    },
  };
}

describe('Client Self-Healing Utilities', () => {
  test('sanitizeCorruptedBrowserCaches removes only malformed JSON or wrong-type keys', () => {
    const store = createMockStorage({
      [SVA_STORAGE_KEYS.STUDENTS]: '[{"id":"STU-1"}]', // valid array
      [SVA_STORAGE_KEYS.CLASSES]: '{corrupt json', // broken JSON
      [SVA_STORAGE_KEYS.EXAM_CONFIGS]: '["wrong-type-array"]', // expected object
      [SVA_STORAGE_KEYS.EXAM_MARKS_STORE]: '{"PT-1":{}}', // valid object
      unrelated_user_pref: 'keep-me',
    });

    const repaired = sanitizeCorruptedBrowserCaches(store);

    expect(repaired).toEqual([SVA_STORAGE_KEYS.CLASSES, SVA_STORAGE_KEYS.EXAM_CONFIGS]);
    expect(store.data[SVA_STORAGE_KEYS.STUDENTS]).toBe('[{"id":"STU-1"}]');
    expect(store.data[SVA_STORAGE_KEYS.EXAM_MARKS_STORE]).toBe('{"PT-1":{}}');
    expect(store.data[SVA_STORAGE_KEYS.CLASSES]).toBeUndefined();
    expect(store.data[SVA_STORAGE_KEYS.EXAM_CONFIGS]).toBeUndefined();
    expect(store.data.unrelated_user_pref).toBe('keep-me');
  });

  test('clearNonAuthErpCaches clears ERP cache keys while leaving unrelated keys intact', () => {
    const store = createMockStorage({
      [SVA_STORAGE_KEYS.STUDENTS]: '[]',
      [SVA_STORAGE_KEYS.SELECTED_EXAM]: 'PT-3',
      custom_other_key: 'safe',
    });

    const cleared = clearNonAuthErpCaches(store);

    expect(cleared).toBe(2);
    expect(store.data[SVA_STORAGE_KEYS.STUDENTS]).toBeUndefined();
    expect(store.data[SVA_STORAGE_KEYS.SELECTED_EXAM]).toBeUndefined();
    expect(store.data.custom_other_key).toBe('safe');
  });

  test('detects chunk load failures and filters benign browser noise', () => {
    expect(isChunkLoadFailureMessage('ChunkLoadError: Loading chunk 42 failed')).toBe(true);
    expect(isChunkLoadFailureMessage('Failed to fetch dynamically imported module')).toBe(true);
    expect(
      isChunkLoadFailureMessage("Cannot read properties of undefined (reading 'call')")
    ).toBe(true);
    expect(
      isChunkLoadFailureMessage(
        "undefined is not an object (evaluating 'execOptions.factory.call')"
      )
    ).toBe(true);
    expect(
      isChunkLoadFailureMessage(
        'TypeError: n is not a function',
        'at __webpack_require__ (/_next/static/chunks/webpack.js:29:18)'
      )
    ).toBe(true);
    expect(isChunkLoadFailureMessage('TypeError: Cannot read properties of undefined')).toBe(false);

    expect(isBenignBrowserNoise('ResizeObserver loop limit exceeded')).toBe(true);
    expect(isBenignBrowserNoise('AbortError: The operation was aborted')).toBe(true);
    expect(isBenignBrowserNoise('TypeError: student.marks is undefined')).toBe(false);
  });

  test('shouldAllowAutoReload enforces cooldown to prevent infinite reload loops', () => {
    const session = createMockStorage();
    const t0 = 1_700_000_000_000;

    expect(shouldAllowAutoReload(session, t0, 60_000)).toBe(true);
    expect(shouldAllowAutoReload(session, t0 + 10_000, 60_000)).toBe(false);
    expect(shouldAllowAutoReload(session, t0 + 61_000, 60_000)).toBe(true);
  });

  test('installClientApiGuardian does not throw when window.fetch is a getter-only property', () => {
    const mockNativeFetch = (async () => new Response('ok')) as unknown as typeof fetch;

    // Case 1: non-configurable getter-only window.fetch (throws on direct assignment)
    const lockedWindow: Record<string, unknown> = {
      location: { origin: 'https://example.test' },
    };
    Object.defineProperty(lockedWindow, 'fetch', {
      get: () => mockNativeFetch,
      configurable: false,
      enumerable: true,
    });

    const uninstallLocked = installClientApiGuardian(lockedWindow);
    expect(lockedWindow.__svaApiGuardianInstalled).toBeUndefined();
    expect(lockedWindow.fetch).toBe(mockNativeFetch);
    expect(() => uninstallLocked()).not.toThrow();

    // Case 2: configurable getter-only window.fetch (patches via defineProperty and restores cleanly)
    const configurableWindow: Record<string, unknown> = {
      location: { origin: 'https://example.test' },
    };
    Object.defineProperty(configurableWindow, 'fetch', {
      get: () => mockNativeFetch,
      configurable: true,
      enumerable: true,
    });

    const uninstallConfigurable = installClientApiGuardian(configurableWindow);
    expect(configurableWindow.__svaApiGuardianInstalled).toBe(true);
    expect(typeof configurableWindow.fetch).toBe('function');
    expect(() => uninstallConfigurable()).not.toThrow();
    expect(configurableWindow.__svaApiGuardianInstalled).toBe(false);
    expect(configurableWindow.fetch).toBe(mockNativeFetch);
  });
});
