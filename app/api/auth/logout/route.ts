import { NextRequest, NextResponse } from 'next/server';
import { formatDurationCompact } from '@/lib/audit-retention';
import { ADMIN_SESSION_COOKIE_NAME } from '@/lib/auth';
import {
  getMaskedRequestSource,
  getRequestAuthSession,
  isHttpsRequest,
  isSameOriginMutation,
} from '@/lib/auth-server';
import { getSchoolDb } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  if (!isSameOriginMutation(req)) {
    return NextResponse.json({ error: 'Cross-origin mutation rejected' }, { status: 403 });
  }

  const session = getRequestAuthSession(req);
  if (session) {
    try {
      const db = getSchoolDb();
      const now = Date.now();
      const loginAt = db.getLatestLoginTimestampForActor(session.sub, now - 24 * 60 * 60 * 1000);
      const durationStr =
        loginAt !== null && now >= loginAt ? formatDurationCompact(now - loginAt) : '';
      const durationSuffix = durationStr ? ` · active ${durationStr}` : '';

      db.appendAuditLog({
        actor: session.sub,
        role: session.role,
        action: 'auth.logout',
        entityType: 'session',
        entityId: session.sub,
        summary: `${session.sub} (${session.role}) signed out${durationSuffix}`,
        source: getMaskedRequestSource(req),
        createdAt: now,
      });
    } catch {
      // Audit logging is non-blocking
    }
  }

  const res = NextResponse.json({ authenticated: false });
  const https = isHttpsRequest(req);

  res.cookies.set({
    name: ADMIN_SESSION_COOKIE_NAME,
    value: '',
    httpOnly: true,
    sameSite: https ? 'none' : 'lax',
    secure: https,
    partitioned: https,
    path: '/',
    maxAge: 0,
  });

  return res;
}
