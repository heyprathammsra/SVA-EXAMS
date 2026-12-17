import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_SESSION_COOKIE_NAME,
  ADMIN_SESSION_TTL_SECONDS,
  authenticateUserCredentialsAsync,
  checkLoginRateLimit,
  clearLoginFailures,
  createSessionToken,
  REMEMBER_ME_SESSION_TTL_SECONDS,
  recordLoginFailure,
} from '@/lib/auth';
import { getMaskedRequestSource, getRequestClientKey, isHttpsRequest } from '@/lib/auth-server';
import { getSchoolDb } from '@/lib/db';
import { buildProjectedStateJson } from '@/lib/erp-state-projection';
import { readServerStateWithJson } from '@/lib/server-erp-store';

export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, private',
};

export async function POST(req: NextRequest) {
  try {
    const clientKey = getRequestClientKey(req);
    const maskedSource = getMaskedRequestSource(req);
    const body = await req.json().catch(() => null);
    const username = typeof body?.username === 'string' ? body.username.trim() : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    const rememberMe = body?.rememberMe !== false;

    if (!password) {
      return NextResponse.json(
        { authenticated: false, error: 'Please enter your username and password.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const safeActorName = username.slice(0, 64) || 'unknown';
    const rateLimitKey = `${clientKey}::${username.toLowerCase().replace(/^@+/, '') || 'unknown'}`;
    const rateCheck = checkLoginRateLimit(rateLimitKey);
    if (!rateCheck.allowed) {
      try {
        getSchoolDb().appendAuditLog({
          actor: safeActorName,
          role: 'anonymous',
          action: 'auth.rate_limited',
          entityType: 'session',
          entityId: safeActorName,
          summary: `Blocked rate-limited sign-in attempt for "${safeActorName}"`,
          source: maskedSource,
          createdAt: Date.now(),
        });
      } catch {
        // Non-blocking audit log
      }
      return NextResponse.json(
        {
          authenticated: false,
          error: `Too many failed sign-in attempts for this user. Please wait ${Math.ceil(
            rateCheck.retryAfterSeconds / 60
          )} minute(s) before trying again.`,
        },
        {
          status: 429,
          headers: {
            ...NO_STORE_HEADERS,
            'Retry-After': String(rateCheck.retryAfterSeconds),
          },
        }
      );
    }

    const authResult = await authenticateUserCredentialsAsync(username, password);

    if (!authResult.authenticated || !authResult.role || !authResult.username) {
      const failure = recordLoginFailure(rateLimitKey);
      try {
        getSchoolDb().appendAuditLog({
          actor: safeActorName,
          role: 'anonymous',
          action: failure.locked ? 'auth.rate_limited' : 'auth.failed',
          entityType: 'session',
          entityId: safeActorName,
          summary: failure.locked
            ? `Failed sign-in locked account "${safeActorName}" temporarily`
            : `Failed sign-in attempt for "${safeActorName}"`,
          source: maskedSource,
          createdAt: Date.now(),
        });
      } catch {
        // Non-blocking audit log
      }
      if (failure.locked) {
        return NextResponse.json(
          {
            authenticated: false,
            error: 'Too many failed sign-in attempts. Access is temporarily locked for 5 minutes.',
          },
          {
            status: 429,
            headers: {
              ...NO_STORE_HEADERS,
              'Retry-After': String(failure.retryAfterSeconds),
            },
          }
        );
      }
      return NextResponse.json(
        { authenticated: false, error: 'Invalid username or password.' },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    clearLoginFailures(rateLimitKey);

    try {
      getSchoolDb().appendAuditLog({
        actor: authResult.username,
        role: authResult.role,
        action: 'auth.login',
        entityType: 'session',
        entityId: authResult.username,
        summary: `${authResult.username} (${authResult.role}) signed in`,
        source: maskedSource,
        createdAt: Date.now(),
      });
    } catch {
      // Audit logging is non-blocking
    }

    const sessionTtlSeconds = rememberMe
      ? REMEMBER_ME_SESSION_TTL_SECONDS
      : ADMIN_SESSION_TTL_SECONDS;
    const token = createSessionToken({
      username: authResult.username,
      role: authResult.role,
      rememberMe,
      ttlSeconds: sessionTtlSeconds,
    });

    const includeState = req.nextUrl.searchParams.get('includeState') === '1';
    let res: NextResponse;

    if (includeState) {
      const loaded = await readServerStateWithJson().catch(() => null);
      const projectedStateJson = loaded
        ? buildProjectedStateJson({
            state: loaded.state,
            stateJson: loaded.stateJson,
            role: authResult.role,
            teacherProfile: authResult.teacherProfile || null,
            slim: true,
          }).stateJson
        : 'null';
      const bodyStr = `{"authenticated":true,"username":${JSON.stringify(
        authResult.username
      )},"role":${JSON.stringify(authResult.role)},"teacherProfile":${JSON.stringify(
        authResult.teacherProfile || null
      )},"erpState":${projectedStateJson},"token":${JSON.stringify(token)}}`;
      res = new NextResponse(bodyStr, {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...NO_STORE_HEADERS,
        },
      });
    } else {
      res = NextResponse.json(
        {
          authenticated: true,
          username: authResult.username,
          role: authResult.role,
          teacherProfile: authResult.teacherProfile || null,
          token,
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    const https = isHttpsRequest(req);

    res.cookies.set({
      name: ADMIN_SESSION_COOKIE_NAME,
      value: token,
      httpOnly: true,
      sameSite: https ? 'none' : 'lax',
      secure: https,
      partitioned: https,
      path: '/',
      maxAge: sessionTtlSeconds,
    });

    return res;
  } catch {
    return NextResponse.json(
      { authenticated: false, error: 'Unable to sign in right now.' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
