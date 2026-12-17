import { isChunkLoadFailureMessage, shouldAllowAutoReload } from './client-self-heal';

/**
 * Wraps dynamic `import()` calls with automatic transient-network retry
 * and clean stale-chunk recovery. Prevents sporadic mobile LTE hiccups or
 * dev/deploy chunk transitions from crashing Settings, Report Cards, or Designer.
 */
export async function resilientImport<T>(loader: () => Promise<T>): Promise<T> {
  const retryDelaysMs = [250, 750];
  let lastError: unknown;

  for (let attempt = 0; attempt <= retryDelaysMs.length; attempt += 1) {
    try {
      return await loader();
    } catch (err: unknown) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err ?? '');
      const stack = err instanceof Error ? err.stack : undefined;

      // If this is clearly a webpack module factory mismatch, retrying in the
      // same JS runtime won't fix missing __webpack_modules__ entries — reload cleanly once.
      if (
        typeof window !== 'undefined' &&
        isChunkLoadFailureMessage(msg, stack) &&
        msg.toLowerCase().includes("reading 'call'")
      ) {
        if (shouldAllowAutoReload()) {
          window.location.reload();
          // Keep promise pending briefly while the browser navigates away
          return new Promise<T>(() => {});
        }
        throw err;
      }

      if (attempt < retryDelaysMs.length) {
        await new Promise((resolve) => setTimeout(resolve, retryDelaysMs[attempt]));
        continue;
      }

      if (
        typeof window !== 'undefined' &&
        isChunkLoadFailureMessage(msg, stack) &&
        shouldAllowAutoReload()
      ) {
        window.location.reload();
        return new Promise<T>(() => {});
      }
    }
  }

  throw lastError;
}
