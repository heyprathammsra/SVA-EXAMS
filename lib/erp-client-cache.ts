'use client';

import type { PersistedErpState } from '@/lib/erp-persistence';
import type {
  ExamTemplateAssignmentMap,
  ReportCardTemplateConfig,
} from '@/lib/report-card-template';
import type { TeacherProfile } from '@/lib/teacher-permissions';
import { getAdminAuthHeaders } from '@/lib/auth-client';

export interface CachedErpSnapshot {
  state: PersistedErpState;
  etag: string | null;
  templatesLoaded?: boolean;
  teacherProfile?: TeacherProfile | null;
  lastSyncedAt?: string | null;
  role: 'admin' | 'teacher';
  username: string;
  fetchedAt: number;
}

export interface PrefetchErpResult {
  ok: boolean;
  notModified?: boolean;
  templatesOmitted?: boolean;
  state: PersistedErpState | null;
  etag: string | null;
  teacherProfile?: TeacherProfile | null;
  teacherRemoved?: boolean;
  lastSyncedAt?: string | null;
}

export interface FetchTemplatesResult {
  ok: boolean;
  notModified?: boolean;
  reportCardTemplates: ReportCardTemplateConfig[];
  examTemplateAssignments: ExamTemplateAssignmentMap;
  updatedAt: number;
}

let memoryCache: CachedErpSnapshot | null = null;
let inFlightFetch: {
  key: string;
  promise: Promise<PrefetchErpResult>;
} | null = null;

let cachedTemplatesEntry: {
  etag: string | null;
  updatedAt: number;
  reportCardTemplates: ReportCardTemplateConfig[];
  examTemplateAssignments: ExamTemplateAssignmentMap;
} | null = null;
let inFlightTemplatesFetch: Promise<FetchTemplatesResult> | null = null;

function makeScopeKey(role: 'admin' | 'teacher', username: string, slim: boolean): string {
  return `${role}:${username.toLowerCase()}:${slim ? 'slim' : 'full'}`;
}

export function getCachedErpSnapshot(
  role: 'admin' | 'teacher',
  username: string
): CachedErpSnapshot | null {
  if (!memoryCache) return null;
  if (
    memoryCache.role !== role ||
    memoryCache.username.toLowerCase() !== username.toLowerCase()
  ) {
    return null;
  }
  return memoryCache;
}

export function setCachedErpSnapshot(snapshot: {
  state: PersistedErpState;
  etag?: string | null;
  templatesLoaded?: boolean;
  teacherProfile?: TeacherProfile | null;
  lastSyncedAt?: string | null;
  role: 'admin' | 'teacher';
  username: string;
}): void {
  if (!snapshot.state || !snapshot.state.initialized) return;
  const isSameScope =
    memoryCache &&
    memoryCache.role === snapshot.role &&
    memoryCache.username.toLowerCase() === snapshot.username.toLowerCase();
  const prevEtag = isSameScope ? memoryCache!.etag : null;

  // Preserve already-fetched templates if an incoming slim snapshot omitted them
  let mergedState = snapshot.state;
  const incomingHasTemplates =
    Array.isArray(snapshot.state.reportCardTemplates) &&
    snapshot.state.reportCardTemplates.length > 0;
  if (!incomingHasTemplates && cachedTemplatesEntry?.reportCardTemplates.length) {
    mergedState = {
      ...snapshot.state,
      reportCardTemplates: cachedTemplatesEntry.reportCardTemplates,
    };
  } else if (incomingHasTemplates) {
    cachedTemplatesEntry = {
      etag: cachedTemplatesEntry?.etag ?? null,
      updatedAt: snapshot.state.updatedAt || Date.now(),
      reportCardTemplates: snapshot.state.reportCardTemplates!,
      examTemplateAssignments: snapshot.state.examTemplateAssignments || {},
    };
  }

  const nextTemplatesLoaded =
    snapshot.templatesLoaded ??
    (incomingHasTemplates || Boolean(isSameScope && memoryCache?.templatesLoaded));

  memoryCache = {
    state: mergedState,
    etag: snapshot.etag !== undefined ? snapshot.etag : prevEtag,
    templatesLoaded: nextTemplatesLoaded,
    teacherProfile: snapshot.teacherProfile,
    lastSyncedAt: snapshot.lastSyncedAt ?? memoryCache?.lastSyncedAt ?? null,
    role: snapshot.role,
    username: snapshot.username,
    fetchedAt: Date.now(),
  };
}

let lastSelectedStudentId: string | null = null;

export function setLastSelectedStudentId(studentId: string | null): void {
  lastSelectedStudentId = studentId;
}

export function getLastSelectedStudentId(): string | null {
  return lastSelectedStudentId;
}

export function clearCachedErpSnapshot(): void {
  memoryCache = null;
  inFlightFetch = null;
  cachedTemplatesEntry = null;
  inFlightTemplatesFetch = null;
  lastSelectedStudentId = null;
}

/**
 * Starts or reuses an in-flight `/api/erp-state` fetch with ETag validation (`If-None-Match`).
 * Pass `slim: true` for Marks, Remarks, Class, Export, and Settings to omit heavy report card
 * templates and trim initial payload size.
 */
export function prefetchErpState(
  role: 'admin' | 'teacher',
  username: string,
  options?: { forceFresh?: boolean; slim?: boolean }
): Promise<PrefetchErpResult> {
  const slim = Boolean(options?.slim);
  const scopeKey = makeScopeKey(role, username, slim);
  if (!options?.forceFresh && inFlightFetch && inFlightFetch.key === scopeKey) {
    return inFlightFetch.promise;
  }

  const existing = getCachedErpSnapshot(role, username);
  const headers: Record<string, string> = { ...getAdminAuthHeaders() };
  if (!options?.forceFresh && existing?.etag) {
    headers['If-None-Match'] = existing.etag;
  }

  const params = new URLSearchParams();
  if (options?.forceFresh) params.set('fresh', '1');
  if (slim) params.set('slim', '1');
  const qs = params.toString();
  const url = qs ? `/api/erp-state?${qs}` : '/api/erp-state';

  const promise = fetch(url, {
    method: 'GET',
    headers,
    credentials: 'same-origin',
    cache: 'no-store',
  })
    .then(async (res): Promise<PrefetchErpResult> => {
      if (res.status === 304 && existing) {
        memoryCache = {
          ...existing,
          fetchedAt: Date.now(),
        };
        return {
          ok: true,
          notModified: true,
          templatesOmitted: !existing.templatesLoaded,
          state: existing.state,
          etag: existing.etag,
          teacherProfile: existing.teacherProfile,
          lastSyncedAt: existing.lastSyncedAt,
        };
      }
      if (!res.ok) {
        return { ok: false, state: existing?.state ?? null, etag: existing?.etag ?? null };
      }
      const etag = res.headers.get('etag');
      const payload = await res.json().catch(() => null);
      if (role === 'teacher' && payload?.teacherProfile === null) {
        clearCachedErpSnapshot();
        return {
          ok: true,
          state: null,
          etag: null,
          teacherProfile: null,
          teacherRemoved: true,
        };
      }
      const templatesOmitted = Boolean(payload?.templatesOmitted);
      const remoteState: PersistedErpState | null =
        payload?.exists && payload?.state?.initialized
          ? (payload.state as PersistedErpState)
          : null;
      const lastSyncedAt: string | null =
        typeof payload?.syncStatus?.lastSyncedAt === 'string'
          ? payload.syncStatus.lastSyncedAt
          : null;
      const nextTeacherProfile =
        role === 'teacher' && payload?.teacherProfile
          ? (payload.teacherProfile as TeacherProfile)
          : existing?.teacherProfile;

      if (remoteState) {
        setCachedErpSnapshot({
          state: remoteState,
          etag,
          templatesLoaded: !templatesOmitted,
          teacherProfile: nextTeacherProfile,
          lastSyncedAt,
          role,
          username,
        });
      }
      const mergedState = getCachedErpSnapshot(role, username)?.state ?? remoteState;
      return {
        ok: true,
        templatesOmitted,
        state: mergedState,
        etag,
        teacherProfile: nextTeacherProfile,
        lastSyncedAt,
      };
    })
    .catch((): PrefetchErpResult => ({
      ok: false,
      state: existing?.state ?? null,
      etag: existing?.etag ?? null,
    }))
    .finally(() => {
      if (inFlightFetch?.promise === promise) {
        inFlightFetch = null;
      }
    });

  inFlightFetch = { key: scopeKey, promise };
  return promise;
}

/**
 * Fetches full report card templates on demand from `/api/templates` with ETag caching.
 * Called only when entering Report Cards or Template Designer so other pages stay lean.
 */
export function fetchReportCardTemplates(options?: {
  forceFresh?: boolean;
}): Promise<FetchTemplatesResult> {
  if (!options?.forceFresh && inFlightTemplatesFetch) {
    return inFlightTemplatesFetch;
  }

  const headers: Record<string, string> = { ...getAdminAuthHeaders() };
  if (!options?.forceFresh && cachedTemplatesEntry?.etag) {
    headers['If-None-Match'] = cachedTemplatesEntry.etag;
  }

  const promise = fetch('/api/templates', {
    method: 'GET',
    headers,
    credentials: 'same-origin',
    cache: 'no-store',
  })
    .then(async (res): Promise<FetchTemplatesResult> => {
      if (res.status === 304 && cachedTemplatesEntry) {
        return {
          ok: true,
          notModified: true,
          reportCardTemplates: cachedTemplatesEntry.reportCardTemplates,
          examTemplateAssignments: cachedTemplatesEntry.examTemplateAssignments,
          updatedAt: cachedTemplatesEntry.updatedAt,
        };
      }
      if (!res.ok) {
        return {
          ok: false,
          reportCardTemplates: cachedTemplatesEntry?.reportCardTemplates || [],
          examTemplateAssignments: cachedTemplatesEntry?.examTemplateAssignments || {},
          updatedAt: cachedTemplatesEntry?.updatedAt || 0,
        };
      }
      const etag = res.headers.get('etag');
      const payload = await res.json().catch(() => null);
      const templates: ReportCardTemplateConfig[] = Array.isArray(payload?.reportCardTemplates)
        ? payload.reportCardTemplates
        : Array.isArray(payload?.templates)
        ? payload.templates
        : [];
      const assignments: ExamTemplateAssignmentMap =
        payload?.examTemplateAssignments && typeof payload.examTemplateAssignments === 'object'
          ? payload.examTemplateAssignments
          : {};
      const updatedAt = typeof payload?.updatedAt === 'number' ? payload.updatedAt : 0;

      cachedTemplatesEntry = {
        etag,
        updatedAt,
        reportCardTemplates: templates,
        examTemplateAssignments: assignments,
      };
      if (memoryCache) {
        memoryCache = {
          ...memoryCache,
          templatesLoaded: true,
          state: {
            ...memoryCache.state,
            reportCardTemplates: templates,
            examTemplateAssignments: assignments,
          },
        };
      }
      return {
        ok: true,
        reportCardTemplates: templates,
        examTemplateAssignments: assignments,
        updatedAt,
      };
    })
    .catch((): FetchTemplatesResult => ({
      ok: false,
      reportCardTemplates: cachedTemplatesEntry?.reportCardTemplates || [],
      examTemplateAssignments: cachedTemplatesEntry?.examTemplateAssignments || {},
      updatedAt: cachedTemplatesEntry?.updatedAt || 0,
    }))
    .finally(() => {
      if (inFlightTemplatesFetch === promise) {
        inFlightTemplatesFetch = null;
      }
    });

  inFlightTemplatesFetch = promise;
  return promise;
}
