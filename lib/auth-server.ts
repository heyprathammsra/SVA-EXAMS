import { cookies } from 'next/headers';
import { NextRequest } from 'next/server';
import {
  ADMIN_SESSION_COOKIE_NAME,
  AuthSessionPayload,
  createSessionToken,
  extractBearerToken,
  getTeacherProfileByUsername,
  hasLocalUsersFile,
  UserRole,
  verifySessionToken,
} from './auth';
import { maskClientIpForAudit } from './audit-retention';
import type { TeacherProfile } from './teacher-permissions';

export type InitialServerSession =
  | {
      authenticated: true;
      role: UserRole;
      username: string;
      teacherProfile: TeacherProfile | null;
      token: string;
    }
  | {
      authenticated: false;
    };

function isSessionStillActive(session: AuthSessionPayload | null): AuthSessionPayload | null {
  if (!session) return null;
  if (session.role === 'teacher' && hasLocalUsersFile()) {
    const profile = getTeacherProfileByUsername(session.sub);
    if (!profile) return null;
  }
  return session;
}

export function getRequestAuthSession(
  req: NextRequest,
  options?: { allowQueryToken?: boolean }
): AuthSessionPayload | null {
  const bearerToken = extractBearerToken(req.headers.get('authorization'));
  if (bearerToken) {
    const bearerSession = isSessionStillActive(verifySessionToken(bearerToken));
    if (bearerSession) return bearerSession;
  }
  const cookieToken = req.cookies.get(ADMIN_SESSION_COOKIE_NAME)?.value;
  if (cookieToken) {
    const cookieSession = isSessionStillActive(verifySessionToken(cookieToken));
    if (cookieSession) return cookieSession;
  }
  if (options?.allowQueryToken) {
    const queryToken = req.nextUrl.searchParams.get('token')?.trim();
    if (queryToken) {
      const querySession = isSessionStillActive(verifySessionToken(queryToken));
      if (querySession) return querySession;
    }
  }
  return null;
}

export function isRequestAuthenticated(req: NextRequest): boolean {
  return Boolean(getRequestAuthSession(req));
}

export async function getServerComponentAuthSession(): Promise<AuthSessionPayload | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(ADMIN_SESSION_COOKIE_NAME)?.value;
    return isSessionStillActive(verifySessionToken(token));
  } catch {
    return null;
  }
}

export async function getInitialServerSessionProps(): Promise<InitialServerSession> {
  const session = await getServerComponentAuthSession();
  if (!session) {
    return { authenticated: false };
  }
  const teacherProfile =
    session.role === 'teacher' ? getTeacherProfileByUsername(session.sub) : null;
  const token = createSessionToken({
    username: session.sub,
    role: session.role,
    rememberMe: Boolean(session.rm),
  });
  return {
    authenticated: true,
    role: session.role,
    username: session.sub,
    teacherProfile,
    token,
  };
}

export function getRequestClientKey(req: NextRequest): string {
  const forwardedFor = req.headers.get('x-forwarded-for');
  if (forwardedFor) {
    const firstIp = forwardedFor.split(',')[0].trim();
    if (firstIp) return firstIp;
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return 'local-client';
}

export function getMaskedRequestSource(req: NextRequest): string {
  return maskClientIpForAudit(getRequestClientKey(req));
}

export function isHttpsRequest(req: NextRequest): boolean {
  const forwardedProto = req.headers.get('x-forwarded-proto');
  if (forwardedProto) {
    return forwardedProto.split(',')[0].trim().toLowerCase() === 'https';
  }
  const origin = req.headers.get('origin');
  if (origin && origin.toLowerCase().startsWith('https://')) {
    return true;
  }
  const referer = req.headers.get('referer');
  if (referer && referer.toLowerCase().startsWith('https://')) {
    return true;
  }
  return req.nextUrl.protocol === 'https:';
}

export function isSameOriginMutation(req: NextRequest): boolean {
  // Requests carrying an explicit Bearer token header are not vulnerable to ambient cookie CSRF
  if (extractBearerToken(req.headers.get('authorization'))) {
    return true;
  }
  // Custom non-simple header sent explicitly by same-origin scripts
  if (req.headers.get('x-requested-with')) {
    return true;
  }

  const fetchSite = req.headers.get('sec-fetch-site')?.toLowerCase();
  if (fetchSite === 'same-origin' || fetchSite === 'none') {
    return true;
  }
  if (fetchSite === 'cross-site') {
    return false;
  }

  const expectedHost = (
    req.headers.get('x-forwarded-host')?.split(',')[0].trim() ||
    req.headers.get('host')?.trim() ||
    req.nextUrl.host
  ).toLowerCase();

  const isLocalProxyHost =
    expectedHost.startsWith('localhost:') ||
    expectedHost === 'localhost' ||
    expectedHost.startsWith('127.0.0.1:') ||
    expectedHost === '127.0.0.1';

  const originHeader = req.headers.get('origin');
  if (originHeader) {
    try {
      const originHost = new URL(originHeader).host.toLowerCase();
      if (originHost === expectedHost) return true;
      if (isLocalProxyHost && originHost.endsWith('.run.app')) return true;
      return false;
    } catch {
      return false;
    }
  }

  const refererHeader = req.headers.get('referer');
  if (refererHeader) {
    try {
      const refererHost = new URL(refererHeader).host.toLowerCase();
      if (refererHost === expectedHost) return true;
      if (isLocalProxyHost && refererHost.endsWith('.run.app')) return true;
      return false;
    } catch {
      return false;
    }
  }

  return true;
}
