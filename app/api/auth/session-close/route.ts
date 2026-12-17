import { NextRequest, NextResponse } from 'next/server';
import { formatDurationCompact, formatPagePathLabel } from '@/lib/audit-retention';
import { verifySessionToken } from '@/lib/auth';
import {
  getMaskedRequestSource,
  getRequestAuthSession,
  isSameOriginMutation,
} from '@/lib/auth-server';
import { getSchoolDb } from '@/lib/db';

export const dynamic = 'force-dynamic';

const recentCloseEvents = new Map<string, number>();
const DEDUPE_WINDOW_MS = 3000;

export async function POST(req: NextRequest) {
  if (!isSameOriginMutation(req)) {
    return NextResponse.json({ ok: false, error: 'Cross-origin request rejected' }, { status: 403 });
  }

  let body: Record<string, unknown> | null = null;
  try {
    const raw = await req.text();
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        body = parsed as Record<string, unknown>;
      }
    }
  } catch {
    body = null;
  }

  let session = getRequestAuthSession(req);
  if (!session && body && typeof body.token === 'string' && body.token.trim()) {
    session = verifySessionToken(body.token.trim());
  }

  if (!session) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  const source = getMaskedRequestSource(req);
  const now = Date.now();
  const dedupeKey = `${session.sub}::${source}`;
  const lastAt = recentCloseEvents.get(dedupeKey) ?? 0;

  if (now - lastAt >= DEDUPE_WINDOW_MS) {
    recentCloseEvents.set(dedupeKey, now);
    if (recentCloseEvents.size > 500) {
      for (const [k, ts] of recentCloseEvents.entries()) {
        if (now - ts > DEDUPE_WINDOW_MS * 4) {
          recentCloseEvents.delete(k);
        }
      }
    }

    const rawPath = body && typeof body.path === 'string' ? body.path.trim().slice(0, 80) : '';
    const pageLabel = formatPagePathLabel(rawPath);

    try {
      const db = getSchoolDb();
      const loginAt = db.getLatestLoginTimestampForActor(session.sub, now - 24 * 60 * 60 * 1000);
      const durationStr =
        loginAt !== null && now >= loginAt ? formatDurationCompact(now - loginAt) : '';
      const durationSuffix = durationStr ? ` · active ${durationStr}` : '';

      db.appendAuditLog({
        actor: session.sub,
        role: session.role,
        action: 'auth.close',
        entityType: 'session',
        entityId: session.sub,
        summary: `${session.sub} (${session.role}) closed the webapp from ${pageLabel}${durationSuffix}`,
        source,
        createdAt: now,
      });
    } catch {
      // Non-blocking audit write
    }
  }

  return NextResponse.json({ ok: true }, { status: 200, headers: { 'Cache-Control': 'no-store' } });
}
