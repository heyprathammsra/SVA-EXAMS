// In-memory session storage (never persisted to localStorage or sessionStorage,
// preventing token theft via DevTools/XSS and requiring fresh authentication on open).

import { TeacherProfile } from './teacher-permissions';

let inMemorySessionToken: string | null = null;
let inMemoryUserRole: 'admin' | 'teacher' | null = null;
let inMemoryUsername: string | null = null;
let inMemoryTeacherProfile: TeacherProfile | null = null;

export function getStoredAdminToken(): string | null {
  return inMemorySessionToken;
}

export function getStoredUserRole(): 'admin' | 'teacher' | null {
  return inMemoryUserRole;
}

export function getStoredUsername(): string | null {
  return inMemoryUsername;
}

export function getStoredTeacherProfile(): TeacherProfile | null {
  return inMemoryTeacherProfile;
}

export function setStoredAdminSession(
  token: string,
  role: 'admin' | 'teacher',
  username: string,
  teacherProfile: TeacherProfile | null = null
): void {
  inMemorySessionToken = token;
  inMemoryUserRole = role;
  inMemoryUsername = username;
  inMemoryTeacherProfile = teacherProfile;
}

export function setStoredAdminToken(token: string): void {
  inMemorySessionToken = token;
}

export function setStoredTeacherProfile(profile: TeacherProfile | null): void {
  inMemoryTeacherProfile = profile;
}

export function clearStoredAdminToken(): void {
  inMemorySessionToken = null;
  inMemoryUserRole = null;
  inMemoryUsername = null;
  inMemoryTeacherProfile = null;
}

export function getAdminAuthHeaders(): Record<string, string> {
  if (!inMemorySessionToken) return {};
  return { Authorization: `Bearer ${inMemorySessionToken}` };
}

const REMEMBER_PREF_KEY = 'sva_erp_remember_me';
const MANUAL_LOGOUT_TAB_KEY = 'sva_erp_manual_logout';

export function getRememberMePreference(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(REMEMBER_PREF_KEY) !== '0';
  } catch {
    return true;
  }
}

export function setRememberMePreference(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(REMEMBER_PREF_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage quota / privacy mode restrictions
  }
}

export function markManualLogoutForTab(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(MANUAL_LOGOUT_TAB_KEY, '1');
  } catch {
    // Ignore storage restrictions
  }
  try {
    const creds = navigator.credentials as
      | (CredentialsContainer & { preventSilentAccess?: () => Promise<void> })
      | undefined;
    void creds?.preventSilentAccess?.().catch(() => {});
  } catch {
    // Ignore unsupported credential manager API
  }
}

export function clearManualLogoutForTab(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(MANUAL_LOGOUT_TAB_KEY);
  } catch {
    // Ignore storage restrictions
  }
}

export function didManuallyLogOutInTab(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(MANUAL_LOGOUT_TAB_KEY) === '1';
  } catch {
    return false;
  }
}

export async function savePasswordCredentialInBrowser(
  username: string,
  password: string
): Promise<void> {
  if (typeof window === 'undefined' || !username || !password) return;
  try {
    const win = window as Window & {
      PasswordCredential?: new (data: {
        id: string;
        name?: string;
        password: string;
      }) => Credential;
    };
    if (typeof win.PasswordCredential !== 'function' || !navigator.credentials?.store) {
      return;
    }
    const cred = new win.PasswordCredential({
      id: username,
      name: username,
      password,
    });
    await navigator.credentials.store(cred);
  } catch {
    // Gracefully ignore when Credential Management API is unavailable or restricted in iframe
  }
}

export async function getSavedBrowserPasswordCredential(): Promise<{
  username: string;
  password: string;
} | null> {
  if (typeof window === 'undefined' || didManuallyLogOutInTab()) return null;
  try {
    if (!navigator.credentials?.get) return null;
    const cred = (await navigator.credentials.get({
      password: true,
      mediation: 'silent',
    } as CredentialRequestOptions)) as { id?: string; password?: string } | null;
    if (cred && typeof cred.id === 'string' && typeof cred.password === 'string' && cred.password) {
      return { username: cred.id, password: cred.password };
    }
  } catch {
    // Gracefully ignore when silent credential retrieval is blocked or unavailable
  }
  return null;
}

export function reportSessionCloseBeacon(): void {
  if (typeof window === 'undefined') return;
  const token = getStoredAdminToken();
  const role = getStoredUserRole();
  if (!token && !role) return;
  const payload = JSON.stringify({
    ...(token ? { token } : {}),
    path: window.location?.pathname || '/',
  });
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([payload], { type: 'application/json' });
      const queued = navigator.sendBeacon('/api/auth/session-close', blob);
      if (queued) return;
    }
  } catch {
    // Fallback to keepalive fetch below
  }
  try {
    void fetch('/api/auth/session-close', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAdminAuthHeaders(),
      },
      body: payload,
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Ignore unload errors
  }
}

export function recordClientAuditEvent(
  action: 'export.excel' | 'export.csv' | 'export.pdf',
  summary: string,
  entityId: string = 'export'
): void {
  if (typeof window === 'undefined' || !summary.trim()) return;
  try {
    void fetch('/api/db/audit-trail', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAdminAuthHeaders(),
      },
      body: JSON.stringify({
        action,
        summary: summary.trim().slice(0, 200),
        entityId: entityId.trim().slice(0, 80) || 'export',
      }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Non-blocking audit reporting
  }
}

