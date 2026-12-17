'use client';

import type { MarkDeltaItem } from '@/lib/marks-delta-shared';
import { mergePendingMarkDeltas } from '@/lib/exam-safety-helpers';

export const OFFLINE_QUEUE_DB_NAME = 'sva_erp_offline_queue_v1';
export const OFFLINE_QUEUE_STORE_NAME = 'pending_batches';
export const OFFLINE_SYNC_TAG = 'sva-sync-marks';

export interface OfflineQueueRecord {
  accountKey: string;
  deltas: MarkDeltaItem[];
  updatedAt: number;
}

export function buildOfflineAccountKey(role: 'admin' | 'teacher', username?: string): string {
  const cleanUser = (username || role || 'user').trim().toLowerCase();
  return `${role}:${cleanUser}`;
}

function isIndexedDbSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openOfflineQueueDb(): Promise<IDBDatabase | null> {
  if (!isIndexedDbSupported()) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(OFFLINE_QUEUE_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(OFFLINE_QUEUE_STORE_NAME)) {
          db.createObjectStore(OFFLINE_QUEUE_STORE_NAME, { keyPath: 'accountKey' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Loads all queued offline mark/remark deltas previously saved on this device for the signed-in account.
 */
export async function loadOfflineQueuedDeltas(accountKey: string): Promise<MarkDeltaItem[]> {
  if (!accountKey) return [];
  const db = await openOfflineQueueDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(OFFLINE_QUEUE_STORE_NAME, 'readonly');
      const store = tx.objectStore(OFFLINE_QUEUE_STORE_NAME);
      const getReq = store.get(accountKey);
      getReq.onsuccess = () => {
        const record = getReq.result as OfflineQueueRecord | undefined;
        resolve(Array.isArray(record?.deltas) ? record.deltas : []);
      };
      getReq.onerror = () => resolve([]);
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

/**
 * Replaces the stored offline queue for an account (or deletes the record when empty).
 */
export async function saveOfflineQueuedDeltas(
  accountKey: string,
  deltas: MarkDeltaItem[]
): Promise<void> {
  if (!accountKey) return;
  const db = await openOfflineQueueDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(OFFLINE_QUEUE_STORE_NAME, 'readwrite');
      const store = tx.objectStore(OFFLINE_QUEUE_STORE_NAME);
      if (deltas.length === 0) {
        store.delete(accountKey);
      } else {
        const record: OfflineQueueRecord = {
          accountKey,
          deltas,
          updatedAt: Date.now(),
        };
        store.put(record);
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

/**
 * Merges incoming offline deltas into the durable IndexedDB queue and registers
 * Service Worker Background Sync (on Chromium/Android) so edits can upload even
 * after the tab is closed once connectivity returns.
 */
export async function enqueueOfflineDeltas(
  accountKey: string,
  incoming: MarkDeltaItem[]
): Promise<MarkDeltaItem[]> {
  if (!accountKey || incoming.length === 0) {
    return loadOfflineQueuedDeltas(accountKey);
  }
  const existing = await loadOfflineQueuedDeltas(accountKey);
  const merged = mergePendingMarkDeltas(existing, incoming);
  await saveOfflineQueuedDeltas(accountKey, merged);
  void registerOfflineBackgroundSync();
  return merged;
}

export async function clearOfflineQueuedDeltas(accountKey: string): Promise<void> {
  await saveOfflineQueuedDeltas(accountKey, []);
}

/**
 * Requests Background Sync from the active service worker registration if supported.
 * Silently no-ops on Safari/iOS where foreground reopen sync handles replay instead.
 */
export async function registerOfflineBackgroundSync(): Promise<boolean> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return false;
  try {
    const registration = await navigator.serviceWorker.ready;
    const syncManager = (
      registration as ServiceWorkerRegistration & {
        sync?: { register: (tag: string) => Promise<void> };
      }
    ).sync;
    if (syncManager && typeof syncManager.register === 'function') {
      await syncManager.register(OFFLINE_SYNC_TAG);
      return true;
    }
  } catch {
    // Background Sync unavailable or denied; foreground online listener will replay instead.
  }
  return false;
}

/**
 * Produces a concise human-readable label for a queued delta item in the offline review drawer.
 */
export function describeOfflineDeltaItem(
  item: MarkDeltaItem,
  studentNameLookup?: Map<string, { name: string; rollNo: string; section: string }>
): { title: string; detail: string; valueLabel: string } {
  if (item.kind === 'subject_mark') {
    const stu = studentNameLookup?.get(item.studentId);
    const stuLabel = stu ? `${stu.name} (Roll ${stu.rollNo})` : item.studentId;
    return {
      title: stuLabel,
      detail: `${item.examId} · ${item.subject}`,
      valueLabel: item.value === null ? 'Cleared' : String(item.value),
    };
  }
  if (item.kind === 'internal_breakdown') {
    const stu = studentNameLookup?.get(item.studentId);
    const stuLabel = stu ? `${stu.name} (Roll ${stu.rollNo})` : item.studentId;
    return {
      title: stuLabel,
      detail: `${item.examId} · ${item.subject} breakdown`,
      valueLabel: item.total === null ? 'Cleared' : String(item.total),
    };
  }
  if (item.kind === 'student_remark') {
    const stu = studentNameLookup?.get(item.studentId);
    const stuLabel = stu ? `${stu.name} (Roll ${stu.rollNo})` : item.studentId;
    const scope = item.subject ? `${item.subject} remark` : 'Class teacher remark';
    return {
      title: stuLabel,
      detail: `${item.examId || 'Exam'} · ${scope}`,
      valueLabel: item.remark.trim() ? `"${item.remark.trim().slice(0, 28)}${item.remark.trim().length > 28 ? '…' : ''}"` : 'Cleared',
    };
  }
  if (item.kind === 'student_patch') {
    const stu = studentNameLookup?.get(item.studentId);
    return {
      title: stu ? stu.name : item.studentId,
      detail: 'Student profile update',
      valueLabel: 'Updated',
    };
  }
  if (item.kind === 'student_upsert') {
    return {
      title: item.student.name || item.student.id,
      detail: `Roster · ${item.student.section}`,
      valueLabel: 'Saved',
    };
  }
  if (item.kind === 'student_delete') {
    return {
      title: item.studentId,
      detail: 'Roster update',
      valueLabel: 'Removed',
    };
  }
  return {
    title: 'Exam configuration',
    detail: 'Workspace settings',
    valueLabel: 'Updated',
  };
}
