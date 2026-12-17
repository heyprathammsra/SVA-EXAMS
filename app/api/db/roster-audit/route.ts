import { NextRequest, NextResponse } from 'next/server';
import { getRequestAuthSession } from '@/lib/auth-server';
import { getSchoolDb } from '@/lib/db';
import { computeRosterDataAudit } from '@/lib/db/roster-audit';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const session = getRequestAuthSession(req);
  if (!session) {
    return NextResponse.json({ ok: false, error: 'Authentication required' }, { status: 401 });
  }
  if (session.role !== 'admin') {
    return NextResponse.json(
      { ok: false, error: 'Administrator privileges required' },
      { status: 403 }
    );
  }

  try {
    const db = getSchoolDb();
    const state = db.readFullState();
    const report = computeRosterDataAudit(state);

    return NextResponse.json(
      { ok: true, report },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
      }
    );
  } catch (err: unknown) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to run roster data-quality audit',
      },
      { status: 500 }
    );
  }
}
