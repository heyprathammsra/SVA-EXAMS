import { getAdminAuthHeaders } from './auth-client';
import { SVA_STORAGE_KEYS } from './erp-persistence';

const AUTO_RELOAD_GUARD_KEY = 'sva_self_heal_last_reload_ms';
const DEFAULT_RELOAD_COOLDOWN_MS = 15_000;

export const SVA_JSON_CACHE_VALIDATORS: Array<{
  key: string;
  expectedType: 'array' | 'object';
}> = [
  { key: SVA_STORAGE_KEYS.CLASSES, expectedType: 'array' },
  { key: SVA_STORAGE_KEYS.STUDENTS, expectedType: 'array' },
  { key: SVA_STORAGE_KEYS.EXAM_CONFIGS, expectedType: 'object' },
  { key: SVA_STORAGE_KEYS.EXAM_MARKS_STORE, expectedType: 'object' },
  { key: SVA_STORAGE_KEYS.EXAM_BREAKDOWNS_STORE, expectedType: 'object' },
  { key: SVA_STORAGE_KEYS.EXAM_REMARKS_STORE, expectedType: 'object' },
  { key: SVA_STORAGE_KEYS.REPORT_CARD_TEMPLATES, expectedType: 'array' },
  { key: SVA_STORAGE_KEYS.EXAM_TEMPLATE_ASSIGNMENTS, expectedType: 'object' },
];

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/**
 * Inspects cached ERP JSON entries in localStorage and surgically removes
 * any corrupted or structurally invalid keys so the app seamlessly re-hydrates
 * clean data from the SQLite school server instead of crashing.
 */
export function sanitizeCorruptedBrowserCaches(storage?: StorageLike | null): string[] {
  const target: StorageLike | null =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;

  if (!target) return [];

  const repairedKeys: string[] = [];

  for (const { key, expectedType } of SVA_JSON_CACHE_VALIDATORS) {
    let raw: string | null = null;
    try {
      raw = target.getItem(key);
    } catch {
      continue;
    }
    if (!raw) continue;

    let isCorrupt = false;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (expectedType === 'array') {
        if (!Array.isArray(parsed)) isCorrupt = true;
      } else {
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          isCorrupt = true;
        }
      }
    } catch {
      isCorrupt = true;
    }

    if (isCorrupt) {
      try {
        target.removeItem(key);
        repairedKeys.push(key);
      } catch {}
    }
  }

  return repairedKeys;
}

/**
 * Clears all local ERP data cache keys (leaving auth cookies/in-memory session intact)
 * so the app fetches fresh authoritative data directly from the SQLite server.
 */
export function clearNonAuthErpCaches(storage?: StorageLike | null): number {
  const target: StorageLike | null =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;

  if (!target) return 0;

  let clearedCount = 0;
  for (const key of Object.values(SVA_STORAGE_KEYS)) {
    try {
      if (target.getItem(key) !== null) {
        target.removeItem(key);
        clearedCount += 1;
      }
    } catch {}
  }
  return clearedCount;
}

/**
 * Detects Next.js / Webpack stale bundle chunk & module-factory mismatch errors
 * (including `Cannot read properties of undefined (reading 'call')` from webpack's
 * `execOptions.factory.call(...)`) that happen when a user loads a lazy chunk
 * compiled after an update or server restart.
 */
export function isChunkLoadFailureMessage(message: unknown, stack?: unknown): boolean {
  if (typeof message !== 'string' || !message) return false;
  const lower = message.toLowerCase();
  if (
    lower.includes('chunkloaderror') ||
    lower.includes('loading chunk') ||
    lower.includes('loading css chunk') ||
    lower.includes('failed to fetch dynamically imported module') ||
    lower.includes('importing a module script failed') ||
    lower.includes('dynamically imported module') ||
    lower.includes("reading 'call'") ||
    lower.includes('reading "call"') ||
    lower.includes('factory.call') ||
    lower.includes('execoptions.factory is undefined') ||
    lower.includes('__webpack_modules__')
  ) {
    return true;
  }
  if (typeof stack === 'string' && stack) {
    const stackLower = stack.toLowerCase();
    if (
      stackLower.includes('__webpack_require__') &&
      (lower.includes('is not a function') || lower.includes('undefined'))
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Filters out harmless browser noise (ResizeObserver notifications, aborted fetches,
 * dev-mode HMR WebSocket messages) so we never trigger false recovery reports.
 */
export function isBenignBrowserNoise(message: unknown): boolean {
  if (typeof message !== 'string') return true;
  const lower = message.trim().toLowerCase();
  if (!lower) return true;
  return (
    lower.includes('resizeobserver loop') ||
    lower.includes('aborterror') ||
    lower.includes('the operation was aborted') ||
    lower.includes('websocket') ||
    lower.includes('script error.')
  );
}

/**
 * Prevents infinite reload loops by allowing at most one automatic reload
 * per `cooldownMs` window (default 60 seconds).
 */
export function shouldAllowAutoReload(
  sessionStore?: StorageLike | null,
  nowMs: number = Date.now(),
  cooldownMs: number = DEFAULT_RELOAD_COOLDOWN_MS
): boolean {
  const target: StorageLike | null =
    sessionStore !== undefined
      ? sessionStore
      : typeof window !== 'undefined'
        ? window.sessionStorage
        : null;

  if (!target) return false;

  try {
    const raw = target.getItem(AUTO_RELOAD_GUARD_KEY);
    const lastMs = raw ? Number(raw) : 0;
    if (Number.isFinite(lastMs) && lastMs > 0 && nowMs - lastMs < cooldownMs) {
      return false;
    }
    target.setItem(AUTO_RELOAD_GUARD_KEY, String(nowMs));
    return true;
  } catch {
    return false;
  }
}

/**
 * Sends a fire-and-forget notification to `/api/db/auto-repair` so school admins
 * have visibility into client crashes or corrupted caches that self-healed automatically.
 */
export function reportClientAutoRecovery(params: {
  source: string;
  message: string;
  recoveryAction: string;
  route?: string;
  stack?: string;
}): void {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return;
  try {
    const route = params.route || window.location.pathname || '/';
    const nativeFetch =
      (window as unknown as { __svaNativeFetch?: typeof fetch }).__svaNativeFetch ||
      window.fetch.bind(window);
    void nativeFetch('/api/db/auto-repair', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        ...getAdminAuthHeaders(),
      },
      body: JSON.stringify({
        action: 'report_client_error',
        source: params.source.slice(0, 64),
        message: params.message.slice(0, 240),
        recoveryAction: params.recoveryAction.slice(0, 120),
        route: route.slice(0, 120),
        ...(params.stack ? { stack: params.stack.slice(0, 1200) } : {}),
      }),
      keepalive: true,
    }).catch(() => {});
  } catch {}
}

export function isRetryableTransientStatus(status: number): boolean {
  return status === 502 || status === 503 || status === 504;
}

/**
 * Installs a lightweight, non-invasive fetch resilience wrapper for same-origin `/api/*` calls:
 * - Automatically retries idempotent GET requests up to 2 times on transient network or 502/503/504 errors.
 * - Captures unexpected 5xx API failures (excluding `/api/db/auto-repair`, `/api/db/bug-doctor`, and SSE `/api/events`)
 *   so the Admin AI Bug Doctor can diagnose server bugs automatically.
 */
export function installClientApiGuardian(targetWindow?: unknown): () => void {
  const winObj = (targetWindow ?? (typeof window !== 'undefined' ? window : null)) as
    | (Window & {
        __svaApiGuardianInstalled?: boolean;
        __svaNativeFetch?: typeof fetch;
      })
    | null;

  if (!winObj || typeof winObj.fetch !== 'function') {
    return () => {};
  }
  if (winObj.__svaApiGuardianInstalled) {
    return () => {};
  }

  const nativeFetch = winObj.fetch.bind(winObj);
  winObj.__svaNativeFetch = nativeFetch;

  const extractRelativeApiPath = (input: RequestInfo | URL): string | null => {
    try {
      const rawUrl =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      if (rawUrl.startsWith('/api/')) return rawUrl.split('?')[0];
      const parsed = new URL(rawUrl, winObj.location.origin);
      if (parsed.origin === winObj.location.origin && parsed.pathname.startsWith('/api/')) {
        return parsed.pathname;
      }
      return null;
    } catch {
      return null;
    }
  };

  const wrappedFetch: typeof fetch = async (
    input: RequestInfo | URL,
    init?: RequestInit
  ): Promise<Response> => {
    const apiPath = extractRelativeApiPath(input);
    if (
      !apiPath ||
      apiPath.startsWith('/api/db/auto-repair') ||
      apiPath.startsWith('/api/db/bug-doctor') ||
      apiPath.startsWith('/api/events')
    ) {
      return nativeFetch(input, init);
    }

    const method = (
      init?.method ||
      (typeof input !== 'string' && !(input instanceof URL) ? input.method : 'GET') ||
      'GET'
    ).toUpperCase();
    const canRetry = method === 'GET' && !init?.signal?.aborted;
    const retryDelays = [350, 900];
    let lastError: unknown = null;

    for (let attempt = 0; attempt <= (canRetry ? retryDelays.length : 0); attempt += 1) {
      try {
        const res = await nativeFetch(input, init);
        if (canRetry && isRetryableTransientStatus(res.status) && attempt < retryDelays.length) {
          await new Promise((r) => setTimeout(r, retryDelays[attempt]));
          continue;
        }
        if (res.status >= 500) {
          reportClientAutoRecovery({
            source: 'api_5xx_error',
            message: `${method} ${apiPath} returned HTTP ${res.status}`,
            recoveryAction: attempt > 0 ? `retried_${attempt}_times_then_logged` : 'captured_api_failure',
            route: apiPath,
          });
        } else if (attempt > 0) {
          reportClientAutoRecovery({
            source: 'api_transient_recovery',
            message: `${method} ${apiPath} recovered on retry #${attempt}`,
            recoveryAction: 'auto_retried_and_recovered',
            route: apiPath,
          });
        }
        return res;
      } catch (err: unknown) {
        lastError = err;
        if (init?.signal?.aborted) {
          throw err;
        }
        if (canRetry && attempt < retryDelays.length) {
          await new Promise((r) => setTimeout(r, retryDelays[attempt]));
          continue;
        }
        const msg = err instanceof Error ? err.message : String(err);
        if (!isBenignBrowserNoise(msg)) {
          reportClientAutoRecovery({
            source: 'api_network_error',
            message: `${method} ${apiPath} failed: ${msg}`,
            recoveryAction: canRetry ? 'exhausted_auto_retries' : 'captured_network_failure',
            route: apiPath,
          });
        }
        throw err;
      }
    }

    throw lastError;
  };

  // Some embedded browser/preview runtimes define window.fetch as a getter-only property.
  // Check descriptor first and fall back gracefully so we never crash the root UI boundary.
  const originalDescriptor = Object.getOwnPropertyDescriptor(winObj, 'fetch');
  let patchedViaDefineProperty = false;
  try {
    if (originalDescriptor && !originalDescriptor.writable) {
      if (!originalDescriptor.configurable) {
        return () => {};
      }
      Object.defineProperty(winObj, 'fetch', {
        value: wrappedFetch,
        writable: true,
        configurable: true,
        enumerable: originalDescriptor.enumerable ?? true,
      });
      patchedViaDefineProperty = true;
    } else {
      winObj.fetch = wrappedFetch;
    }
  } catch {
    return () => {};
  }

  winObj.__svaApiGuardianInstalled = true;

  return () => {
    try {
      if (patchedViaDefineProperty && originalDescriptor) {
        Object.defineProperty(winObj, 'fetch', originalDescriptor);
      } else if (winObj.__svaNativeFetch) {
        winObj.fetch = winObj.__svaNativeFetch;
      }
    } catch {
      // Ignore non-writable window.fetch on unmount
    }
    winObj.__svaApiGuardianInstalled = false;
  };
}
