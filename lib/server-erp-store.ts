import { unlink } from 'node:fs/promises';
import { getSchoolDb, LEGACY_JSON_STATE_PATH } from './db';
import type {
  ApplyDeltaSqlParams,
  EditedMarkCellRecord,
  FullStateWriteOptions,
  PersistedServerErpState,
} from './db/adapter';
import { PersistedErpState, resolveLiveExamId } from './erp-persistence';
import type { MarkDeltaItem } from './marks-delta-shared';

export const SERVER_STATE_FILE = LEGACY_JSON_STATE_PATH;

export interface LocalServerSyncStatus {
  status: 'syncing' | 'synced' | 'error';
  provider: 'sqlite-wal';
  pendingExams: string[];
  needsFullSync: boolean;
  cloudBackupPending: boolean;
  lastSyncedAt: string | null;
  lastError: string | null;
}

let stateFileLock: Promise<unknown> = Promise.resolve();

export function withServerStateLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = stateFileLock.then(fn, fn);
  stateFileLock = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

export function normalizeLoadedServerState(state: PersistedErpState): PersistedErpState {
  const resolvedLiveExamId = resolveLiveExamId({
    liveExamId: state.liveExamId,
    selectedExam: state.selectedExam,
    examConfigs: state.examConfigs,
  });
  if (state.liveExamId === resolvedLiveExamId) {
    return state;
  }
  return {
    ...state,
    liveExamId: resolvedLiveExamId,
  };
}

interface ServerStateReadCache {
  dbPath: string;
  updatedAt: number;
  dataVersion: number;
  state: PersistedErpState;
  stateJson: string | null;
}

const globalForStateCache = globalThis as unknown as {
  __svaErpStateCache?: ServerStateReadCache | null;
};

export function invalidateServerStateCache(): void {
  globalForStateCache.__svaErpStateCache = null;
}

function updateServerStateCacheAfterWrite(
  db: ReturnType<typeof getSchoolDb>,
  persistedState: PersistedErpState
): void {
  try {
    const version = db.getStateVersion();
    if (!version.initialized) {
      globalForStateCache.__svaErpStateCache = null;
      return;
    }
    const normalized = normalizeLoadedServerState(persistedState);
    globalForStateCache.__svaErpStateCache = {
      dbPath: db.dbPath,
      updatedAt: version.updatedAt,
      dataVersion: version.dataVersion,
      state: normalized,
      stateJson: null,
    };
  } catch {
    globalForStateCache.__svaErpStateCache = null;
  }
}

export function getServerStateVersion(): {
  initialized: boolean;
  updatedAt: number;
  dataVersion: number;
} {
  try {
    return getSchoolDb().getStateVersion();
  } catch {
    return { initialized: false, updatedAt: 0, dataVersion: 0 };
  }
}

export async function readServerStateWithJson(): Promise<{
  state: PersistedErpState;
  stateJson: string;
} | null> {
  const state = await readServerStateFile();
  if (!state) return null;
  const cached = globalForStateCache.__svaErpStateCache;
  if (cached && cached.state === state) {
    if (!cached.stateJson) {
      cached.stateJson = JSON.stringify(state);
    }
    return { state, stateJson: cached.stateJson };
  }
  return { state, stateJson: JSON.stringify(state) };
}

export async function readServerStateFile(): Promise<PersistedErpState | null> {
  try {
    const db = getSchoolDb();
    const version = db.getStateVersion();
    if (!version.initialized) {
      globalForStateCache.__svaErpStateCache = null;
      return null;
    }

    const cached = globalForStateCache.__svaErpStateCache;
    if (
      cached &&
      cached.dbPath === db.dbPath &&
      cached.updatedAt === version.updatedAt &&
      cached.dataVersion === version.dataVersion
    ) {
      return cached.state;
    }

    const state = db.readFullState();
    if (state && state.initialized) {
      const normalized = normalizeLoadedServerState(state);
      globalForStateCache.__svaErpStateCache = {
        dbPath: db.dbPath,
        updatedAt: version.updatedAt,
        dataVersion: version.dataVersion,
        state: normalized,
        stateJson: null,
      };
      return normalized;
    }
    globalForStateCache.__svaErpStateCache = null;
    return null;
  } catch {
    return null;
  }
}

export async function writeServerStateFile(
  stateToPersist: PersistedServerErpState,
  options?: FullStateWriteOptions
): Promise<void> {
  const db = getSchoolDb();
  invalidateServerStateCache();
  db.writeFullState(stateToPersist, options);
  // Preserve existing templates/assignments when omitted by writeFullState by only warming cache if present
  if (
    Array.isArray(stateToPersist.reportCardTemplates) &&
    stateToPersist.reportCardTemplates.length > 0
  ) {
    updateServerStateCacheAfterWrite(db, stateToPersist);
  }
}

export async function applyMarkDeltasToServerDb(
  params: ApplyDeltaSqlParams
): Promise<EditedMarkCellRecord[]> {
  const db = getSchoolDb();
  invalidateServerStateCache();
  const editedCells = db.applyMarkDeltas(params);
  updateServerStateCacheAfterWrite(db, params.nextState);
  return editedCells;
}

export async function deleteServerStateFile(): Promise<void> {
  const db = getSchoolDb();
  invalidateServerStateCache();
  db.clearErpData();
  try {
    await unlink(SERVER_STATE_FILE);
  } catch (err: unknown) {
    if ((err as { code?: string })?.code !== 'ENOENT') throw err;
  }
}

export async function hydrateServerStateIfCold(): Promise<PersistedErpState | null> {
  return readServerStateFile();
}

export function getLocalServerSyncStatus(updatedAt?: number | null): LocalServerSyncStatus {
  let timestampMs = typeof updatedAt === 'number' && updatedAt > 0 ? updatedAt : null;
  if (!timestampMs) {
    try {
      const health = getSchoolDb().getHealth();
      timestampMs = health.updatedAt;
    } catch {
      timestampMs = null;
    }
  }
  return {
    status: 'synced',
    provider: 'sqlite-wal',
    pendingExams: [],
    needsFullSync: false,
    cloudBackupPending: false,
    lastSyncedAt: timestampMs
      ? new Date(timestampMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : null,
    lastError: null,
  };
}

// ============================================================================
// Real-Time In-Process SSE Event Bus
// ============================================================================
export type ErpServerEvent =
  | {
      type: 'erp_update';
      updatedAt: number;
      dirtyExams?: string[];
      actor?: string;
      deltas?: MarkDeltaItem[];
    }
  | {
      type: 'sheet_sync';
      status: 'syncing' | 'synced' | 'error';
      pendingExams: string[];
      lastSyncedAt: string | null;
      lastError: string | null;
    }
  | { type: 'users_update'; updatedAt: number };

type EventListener = (event: ErpServerEvent) => void;

export interface ConnectedClientMeta {
  username: string;
  role: string;
  connectedAt: number;
}

export interface ConnectedClientsSummary {
  totalConnections: number;
  users: Array<{ username: string; role: string; connections: number }>;
}

const globalForSse = globalThis as unknown as {
  __svaErpEventListeners?: Set<EventListener>;
  __svaErpClientMeta?: Map<EventListener, ConnectedClientMeta>;
};

function getListenerSet(): Set<EventListener> {
  if (!globalForSse.__svaErpEventListeners) {
    globalForSse.__svaErpEventListeners = new Set<EventListener>();
  }
  return globalForSse.__svaErpEventListeners;
}

function getClientMetaMap(): Map<EventListener, ConnectedClientMeta> {
  if (!globalForSse.__svaErpClientMeta) {
    globalForSse.__svaErpClientMeta = new Map<EventListener, ConnectedClientMeta>();
  }
  return globalForSse.__svaErpClientMeta;
}

export function subscribeErpEvents(
  listener: EventListener,
  clientInfo?: { username: string; role: string }
): () => void {
  const listeners = getListenerSet();
  const metaMap = getClientMetaMap();
  listeners.add(listener);
  if (clientInfo) {
    metaMap.set(listener, {
      username: clientInfo.username,
      role: clientInfo.role,
      connectedAt: Date.now(),
    });
  }
  return () => {
    listeners.delete(listener);
    metaMap.delete(listener);
  };
}

export function getConnectedClientsSummary(): ConnectedClientsSummary {
  const listeners = getListenerSet();
  const metaMap = getClientMetaMap();
  const byUser = new Map<string, { username: string; role: string; connections: number }>();

  for (const listener of listeners) {
    const meta = metaMap.get(listener);
    if (!meta) continue;
    const key = `${meta.role}:${meta.username}`;
    const existing = byUser.get(key);
    if (existing) {
      existing.connections += 1;
    } else {
      byUser.set(key, { username: meta.username, role: meta.role, connections: 1 });
    }
  }

  return {
    totalConnections: listeners.size,
    users: Array.from(byUser.values()).sort((a, b) => a.username.localeCompare(b.username)),
  };
}

const MAX_SSE_COALESCED_DELTAS = 60;

function isLightweightBroadcastDelta(d: MarkDeltaItem): boolean {
  return (
    d.kind === 'subject_mark' ||
    d.kind === 'internal_breakdown' ||
    d.kind === 'student_remark' ||
    d.kind === 'student_patch'
  );
}

const globalForSseBroadcast = globalThis as unknown as {
  __svaErpBroadcastTimer?: ReturnType<typeof setTimeout> | null;
  __svaErpPendingUpdate?: {
    updatedAt: number;
    dirtyExams: Set<string>;
    actor?: string;
    deltas: MarkDeltaItem[] | null;
  } | null;
};

function emitNowToListeners(event: ErpServerEvent): void {
  const listeners = getListenerSet();
  for (const listener of listeners) {
    try {
      listener(event);
    } catch {}
  }
}

/**
 * Publishes an SSE event to connected browsers.
 * Rapid `erp_update` bursts (e.g. 40-50 teachers entering marks simultaneously)
 * are coalesced into a 1.5s trailing broadcast so a weak server is never hit by a
 * broadcast storm, while `users_update` and `sheet_sync` events emit immediately.
 * When all coalesced writes are lightweight cell/remark/student patches (<= 60 items),
 * the exact deltas are included so connected browsers apply updates in memory with 0 refetch.
 */
export function publishErpEvent(event: ErpServerEvent): void {
  if (event.type !== 'erp_update') {
    emitNowToListeners(event);
    return;
  }

  const incomingDeltas =
    Array.isArray(event.deltas) &&
    event.deltas.length > 0 &&
    event.deltas.length <= MAX_SSE_COALESCED_DELTAS &&
    event.deltas.every(isLightweightBroadcastDelta)
      ? event.deltas
      : null;

  const pending = globalForSseBroadcast.__svaErpPendingUpdate;
  if (pending) {
    pending.updatedAt = Math.max(pending.updatedAt, event.updatedAt);
    if (event.dirtyExams) {
      for (const ex of event.dirtyExams) pending.dirtyExams.add(ex);
    }
    pending.actor = event.actor;
    if (
      pending.deltas &&
      incomingDeltas &&
      pending.deltas.length + incomingDeltas.length <= MAX_SSE_COALESCED_DELTAS
    ) {
      pending.deltas.push(...incomingDeltas);
    } else {
      pending.deltas = null;
    }
  } else {
    globalForSseBroadcast.__svaErpPendingUpdate = {
      updatedAt: event.updatedAt,
      dirtyExams: new Set(event.dirtyExams || []),
      actor: event.actor,
      deltas: incomingDeltas ? [...incomingDeltas] : null,
    };
  }

  if (globalForSseBroadcast.__svaErpBroadcastTimer) {
    return;
  }

  globalForSseBroadcast.__svaErpBroadcastTimer = setTimeout(() => {
    globalForSseBroadcast.__svaErpBroadcastTimer = null;
    const queued = globalForSseBroadcast.__svaErpPendingUpdate;
    globalForSseBroadcast.__svaErpPendingUpdate = null;
    if (!queued) return;
    emitNowToListeners({
      type: 'erp_update',
      updatedAt: queued.updatedAt,
      dirtyExams: Array.from(queued.dirtyExams),
      actor: queued.actor,
      ...(queued.deltas && queued.deltas.length > 0 ? { deltas: queued.deltas } : {}),
    });
  }, 1500);
}
