'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import AdminLoginScreen from '@/components/AdminLoginScreen';
import AppSelfHealingBoundary from '@/components/AppSelfHealingBoundary';
import { PersistedErpState } from '@/lib/erp-persistence';
import { TeacherProfile } from '@/lib/teacher-permissions';
import type { InitialServerSession } from '@/lib/auth-server';
import {
  clearStoredAdminToken,
  getAdminAuthHeaders,
  getStoredAdminToken,
  markManualLogoutForTab,
  setStoredAdminSession,
} from '@/lib/auth-client';
import { isChunkLoadFailureMessage, shouldAllowAutoReload } from '@/lib/client-self-heal';
import {
  clearCachedErpSnapshot,
  getCachedErpSnapshot,
  prefetchErpState,
  setCachedErpSnapshot,
} from '@/lib/erp-client-cache';

async function loadSchoolErpAppModule() {
  try {
    return await import('@/components/SchoolErpApp');
  } catch (firstErr: unknown) {
    await new Promise((resolve) => setTimeout(resolve, 350));
    try {
      return await import('@/components/SchoolErpApp');
    } catch (secondErr: unknown) {
      const msg =
        secondErr instanceof Error
          ? secondErr.message
          : firstErr instanceof Error
            ? firstErr.message
            : String(secondErr);
      const stack =
        secondErr instanceof Error
          ? secondErr.stack
          : firstErr instanceof Error
            ? firstErr.stack
            : undefined;
      if (
        typeof window !== 'undefined' &&
        isChunkLoadFailureMessage(msg, stack) &&
        shouldAllowAutoReload()
      ) {
        window.location.reload();
      }
      throw secondErr;
    }
  }
}

const SchoolErpApp = dynamic(() => loadSchoolErpAppModule(), {
  ssr: false,
  loading: () => (
    <div className="min-h-screen bg-[#F6F7F9] flex items-center justify-center p-6">
      <div className="bg-white border border-slate-200/85 rounded-2xl shadow-sm px-6 py-4 text-xs font-medium text-slate-600 flex items-center gap-3">
        <span className="w-4 h-4 rounded-full border-2 border-blue-600 border-t-transparent animate-spin" />
        Loading Saraswati Vidya Academy ERP…
      </div>
    </div>
  ),
});

export type WorkspaceRouteTab =
  | 'spreadsheet'
  | 'class'
  | 'remarks'
  | 'analytics'
  | 'reportcards'
  | 'export';

function resolveTabFromPathname(pathname: string | null): WorkspaceRouteTab {
  if (!pathname) return 'spreadsheet';
  if (pathname.startsWith('/class')) return 'class';
  if (pathname.startsWith('/remarks')) return 'remarks';
  if (pathname.startsWith('/analytics')) return 'analytics';
  if (pathname.startsWith('/report-cards')) return 'reportcards';
  if (pathname.startsWith('/export')) return 'export';
  return 'spreadsheet';
}

interface AuthGateShellProps {
  initialSession?: InitialServerSession;
  initialTab?: WorkspaceRouteTab;
}

export default function AuthGateShell({
  initialSession,
  initialTab,
}: AuthGateShellProps) {
  const pathname = usePathname();
  const resolvedTab = initialTab ?? resolveTabFromPathname(pathname);
  const prewarmStartedRef = useRef(false);
  const seededInitialSessionRef = useRef(false);

  // Seed in-memory session synchronously once on initial mount when SSR already verified the cookie
  if (
    !seededInitialSessionRef.current &&
    typeof window !== 'undefined' &&
    initialSession?.authenticated
  ) {
    seededInitialSessionRef.current = true;
    if (!getStoredAdminToken()) {
      setStoredAdminSession(
        initialSession.token,
        initialSession.role,
        initialSession.username,
        initialSession.teacherProfile
      );
    }
    // Kick off slim /api/erp-state fetch in parallel with dynamic SchoolErpApp JS chunk download
    void prefetchErpState(initialSession.role, initialSession.username, {
      slim: resolvedTab !== 'reportcards',
    });
  }

  const [session, setSession] = useState<{
    authenticated: boolean;
    role: 'admin' | 'teacher';
    username: string;
    teacherProfile: TeacherProfile | null;
    initialErpState: PersistedErpState | null;
  }>(() => {
    if (initialSession?.authenticated) {
      const cached =
        typeof window !== 'undefined'
          ? getCachedErpSnapshot(initialSession.role, initialSession.username)
          : null;
      return {
        authenticated: true,
        role: initialSession.role,
        username: initialSession.username,
        teacherProfile: initialSession.teacherProfile,
        initialErpState: cached?.state ?? null,
      };
    }
    return {
      authenticated: false,
      role: 'admin',
      username: '',
      teacherProfile: null,
      initialErpState: null,
    };
  });

  const prewarmWorkspaceChunk = useCallback(() => {
    if (prewarmStartedRef.current) return;
    prewarmStartedRef.current = true;
    void import('@/components/SchoolErpApp').catch(() => {
      prewarmStartedRef.current = false;
    });
  }, []);

  useEffect(() => {
    if (session.authenticated) return;

    let cancelled = false;
    let idleId: number | null = null;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

    // Wait until the browser is genuinely idle before prewarming the large ERP bundle
    // so cold login page render and /api/auth/login never compete with chunk compilation.
    const schedulePrewarm = () => {
      const win = window as Window & {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
        cancelIdleCallback?: (id: number) => void;
      };
      if (typeof win.requestIdleCallback === 'function') {
        idleId = win.requestIdleCallback(
          () => {
            if (!cancelled) prewarmWorkspaceChunk();
          },
          { timeout: 2200 }
        );
      } else {
        fallbackTimer = setTimeout(() => {
          if (!cancelled) prewarmWorkspaceChunk();
        }, 1600);
      }
    };
    schedulePrewarm();

    // Only probe /api/auth/session on mount if SSR didn't already check OR an in-memory token exists
    const shouldProbeSession = !initialSession || Boolean(getStoredAdminToken());
    if (shouldProbeSession) {
      (async () => {
        try {
          const res = await fetch('/api/auth/session', {
            method: 'GET',
            headers: getAdminAuthHeaders(),
            credentials: 'same-origin',
            cache: 'no-store',
          });
          const data = await res.json().catch(() => null);
          if (
            !cancelled &&
            res.ok &&
            data?.authenticated &&
            (data.role === 'admin' || data.role === 'teacher')
          ) {
            if (typeof data.token === 'string' && data.token) {
              setStoredAdminSession(
                data.token,
                data.role,
                data.username || data.role,
                data.teacherProfile || null
              );
            }
            setSession({
              authenticated: true,
              role: data.role,
              username: data.username || data.role,
              teacherProfile: data.teacherProfile || null,
              initialErpState:
                data.erpState && data.erpState.initialized ? data.erpState : null,
            });
          }
        } catch {
          // Ignore network errors and stay on login screen
        }
      })();
    }

    return () => {
      cancelled = true;
      if (idleId !== null) {
        const win = window as Window & { cancelIdleCallback?: (id: number) => void };
        win.cancelIdleCallback?.(idleId);
      }
      if (fallbackTimer !== null) {
        clearTimeout(fallbackTimer);
      }
    };
  }, [initialSession, prewarmWorkspaceChunk, session.authenticated]);

  const handleAuthenticated = useCallback(
    (
      role: 'admin' | 'teacher',
      username: string,
      teacherProfile: TeacherProfile | null,
      initialErpState: PersistedErpState | null = null
    ) => {
      if (initialErpState && initialErpState.initialized) {
        setCachedErpSnapshot({
          state: initialErpState,
          teacherProfile,
          role,
          username,
        });
      } else {
        void prefetchErpState(role, username, {
          slim: resolvedTab !== 'reportcards',
        });
      }
      setSession({
        authenticated: true,
        role,
        username,
        teacherProfile,
        initialErpState,
      });
    },
    [resolvedTab]
  );

  const handleLogout = useCallback(() => {
    const authHeaders = getAdminAuthHeaders();
    clearStoredAdminToken();
    clearCachedErpSnapshot();
    markManualLogoutForTab();
    fetch('/api/auth/logout', {
      method: 'POST',
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        ...authHeaders,
      },
      credentials: 'same-origin',
      keepalive: true,
    }).catch(() => {});
    setSession({
      authenticated: false,
      role: 'admin',
      username: '',
      teacherProfile: null,
      initialErpState: null,
    });
  }, []);

  if (!session.authenticated) {
    return (
      <AdminLoginScreen
        onAuthenticated={handleAuthenticated}
        onLoginIntent={prewarmWorkspaceChunk}
      />
    );
  }

  return (
    <AppSelfHealingBoundary scope="erp-workspace">
      <SchoolErpApp
        key={`${session.role}-${session.username}`}
        userRole={session.role}
        username={session.username}
        initialTeacherProfile={session.teacherProfile}
        initialErpState={session.initialErpState}
        initialTab={resolvedTab}
        onLogout={handleLogout}
      />
    </AppSelfHealingBoundary>
  );
}
