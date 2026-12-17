import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_SESSION_COOKIE_NAME,
  ADMIN_SESSION_TTL_SECONDS,
  createSessionToken,
  getTeacherProfileByUsername,
  REMEMBER_ME_SESSION_TTL_SECONDS,
} from '@/lib/auth';
import { getRequestAuthSession, isHttpsRequest } from '@/lib/auth-server';
import { buildProjectedStateJson } from '@/lib/erp-state-projection';
import { readServerStateWithJson } from '@/lib/server-erp-store';

export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, private',
};

export async function GET(req: NextRequest) {
  const session = getRequestAuthSession(req);
  if (!session) {
    return NextResponse.json({ authenticated: false }, { headers: NO_STORE_HEADERS });
  }

  const teacherProfile =
    session.role === 'teacher' ? getTeacherProfileByUsername(session.sub) : null;
  const rememberMe = Boolean(session.rm);
  const ttlSeconds = rememberMe ? REMEMBER_ME_SESSION_TTL_SECONDS : ADMIN_SESSION_TTL_SECONDS;
  const token = createSessionToken({
    username: session.sub,
    role: session.role,
    rememberMe,
    ttlSeconds,
  });

  const includeState = req.nextUrl.searchParams.get('includeState') === '1';
  let res: NextResponse;

  if (includeState) {
    const loaded = await readServerStateWithJson().catch(() => null);
    const projectedStateJson = loaded
      ? buildProjectedStateJson({
          state: loaded.state,
          stateJson: loaded.stateJson,
          role: session.role,
          teacherProfile,
          slim: true,
        }).stateJson
      : 'null';
    const bodyStr = `{"authenticated":true,"username":${JSON.stringify(
      session.sub
    )},"role":${JSON.stringify(session.role)},"teacherProfile":${JSON.stringify(
      teacherProfile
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
        username: session.sub,
        role: session.role,
        teacherProfile,
        token,
      },
      { headers: NO_STORE_HEADERS }
    );
  }

  // Slide persistent remember-me cookies forward on active visits so the user stays signed in automatically
  if (rememberMe && req.cookies.get(ADMIN_SESSION_COOKIE_NAME)?.value) {
    const https = isHttpsRequest(req);
    res.cookies.set({
      name: ADMIN_SESSION_COOKIE_NAME,
      value: token,
      httpOnly: true,
      sameSite: https ? 'none' : 'lax',
      secure: https,
      partitioned: https,
      path: '/',
      maxAge: ttlSeconds,
    });
  }

  return res;
}
