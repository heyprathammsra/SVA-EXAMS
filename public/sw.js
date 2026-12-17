const STATIC_CACHE = 'sva-erp-static-v3';
const OFFLINE_QUEUE_DB_NAME = 'sva_erp_offline_queue_v1';
const OFFLINE_QUEUE_STORE_NAME = 'pending_batches';
const OFFLINE_SYNC_TAG = 'sva-sync-marks';

const SHELL_ASSETS = [
  '/school_logo.png',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(SHELL_ASSETS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then(async (keys) => {
        const staleKeys = keys.filter((k) => k !== STATIC_CACHE);
        await Promise.all(staleKeys.map((k) => caches.delete(k)));
        await self.clients.claim();
        if (staleKeys.length > 0) {
          const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
          for (const client of clients) {
            client.postMessage({ type: 'SVA_SW_UPDATED' });
          }
        }
      })
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept API calls, Next.js runtime/chunk bundles, or navigation documents.
  // Mixing cached Next.js JS chunks across builds causes webpack factory mismatches.
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/_next/')) return;

  // Cache-First for immutable fonts and brand icons
  const isImmutableBrandAsset =
    url.pathname.startsWith('/fonts/') ||
    url.pathname === '/school_logo.png' ||
    url.pathname === '/pwa-192x192.png' ||
    url.pathname === '/pwa-512x512.png' ||
    url.pathname === '/pwa-maskable-512x512.png' ||
    url.pathname === '/apple-touch-icon.png';

  if (isImmutableBrandAsset) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        const networkRes = await fetch(req);
        if (networkRes && networkRes.ok && networkRes.type === 'basic') {
          cache.put(req, networkRes.clone()).catch(() => {});
        }
        return networkRes;
      })
    );
  }
});

// =========================================================================
// Background Sync: Replay queued offline mark/remark deltas from IndexedDB
// even if the teacher closed the tab after entering marks offline.
// =========================================================================

function openQueueDb() {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(OFFLINE_QUEUE_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(OFFLINE_QUEUE_STORE_NAME)) {
          db.createObjectStore(OFFLINE_QUEUE_STORE_NAME, { keyPath: 'accountKey' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readAllQueuedBatches() {
  const db = await openQueueDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(OFFLINE_QUEUE_STORE_NAME, 'readonly');
      const store = tx.objectStore(OFFLINE_QUEUE_STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => resolve([]);
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
    } catch {
      try {
        db.close();
      } catch {}
      resolve([]);
    }
  });
}

async function writeBatchRecord(accountKey, deltas) {
  const db = await openQueueDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(OFFLINE_QUEUE_STORE_NAME, 'readwrite');
      const store = tx.objectStore(OFFLINE_QUEUE_STORE_NAME);
      if (!deltas || deltas.length === 0) {
        store.delete(accountKey);
      } else {
        store.put({
          accountKey,
          deltas,
          updatedAt: Date.now(),
        });
      }
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      try {
        db.close();
      } catch {}
      resolve();
    }
  });
}

async function flushOfflineMarksQueueInBackground() {
  const batches = await readAllQueuedBatches();
  if (!batches.length) return;

  let totalSynced = 0;
  let hadRetryableFailure = false;

  for (const batch of batches) {
    if (!batch || !batch.accountKey || !Array.isArray(batch.deltas) || batch.deltas.length === 0) {
      continue;
    }

    const remaining = [];
    const CHUNK_SIZE = 40;
    let authOrPermissionBlocked = false;

    for (let i = 0; i < batch.deltas.length; i += CHUNK_SIZE) {
      const chunk = batch.deltas.slice(i, i + CHUNK_SIZE);
      if (authOrPermissionBlocked) {
        remaining.push(...chunk);
        continue;
      }

      try {
        const res = await fetch('/api/marks', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({ deltas: chunk }),
        });

        if (res.ok) {
          totalSynced += chunk.length;
        } else if (res.status === 401 || res.status === 403 || res.status === 423) {
          // Session expired or exam locked — keep edits safely on device for foreground sign-in/review
          authOrPermissionBlocked = true;
          remaining.push(...chunk);
        } else {
          // Transient 5xx / 429 / 408 — keep for retry
          hadRetryableFailure = true;
          remaining.push(...chunk);
        }
      } catch {
        // Still offline — keep remaining chunks and let Background Sync reschedule
        hadRetryableFailure = true;
        remaining.push(...chunk);
      }
    }

    await writeBatchRecord(batch.accountKey, remaining);
  }

  if (totalSynced > 0) {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clients) {
      client.postMessage({
        type: 'SVA_OFFLINE_QUEUE_SYNCED',
        syncedCount: totalSynced,
      });
    }
  }

  if (hadRetryableFailure) {
    throw new Error('Offline marks sync deferred until stable connectivity');
  }
}

self.addEventListener('sync', (event) => {
  if (event.tag === OFFLINE_SYNC_TAG) {
    event.waitUntil(flushOfflineMarksQueueInBackground());
  }
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SVA_TRIGGER_SYNC') {
    event.waitUntil(flushOfflineMarksQueueInBackground().catch(() => {}));
  }
});
