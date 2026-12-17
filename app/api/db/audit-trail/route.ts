import { NextRequest, NextResponse } from 'next/server';
import {
  AUDIT_RETENTION_DAYS,
  AUDIT_RETENTION_MS,
  AuditCategoryFilter,
  buildStaffSessionSummaries,
  getActionsForAuditCategory,
} from '@/lib/audit-retention';
import {
  getMaskedRequestSource,
  getRequestAuthSession,
  isSameOriginMutation,
} from '@/lib/auth-server';
import { getSchoolDb } from '@/lib/db';

export const dynamic = 'force-dynamic';

const VALID_CATEGORIES = new Set<AuditCategoryFilter>([
  'all',
  'access',
  'marks',
  'exports',
  'admin',
  'alerts',
]);

const ALLOWED_CLIENT_AUDIT_ACTIONS = new Set([
  'export.excel',
  'export.csv',
  'export.pdf',
]);

export async function GET(req: NextRequest) {
  const session = getRequestAuthSession(req);
  if (!session) {
    return NextResponse.json({ ok: false, error: 'Authentication required' }, { status: 401 });
  }

  try {
    const db = getSchoolDb();
    const now = Date.now();
    db.pruneAuditLogsOlderThan(AUDIT_RETENTION_MS, now);

    const mode = (req.nextUrl.searchParams.get('mode') || '').trim().toLowerCase();

    // Any authenticated teacher/admin can fetch active post-1h edited mark cells for grid highlighting
    if (mode === 'edited-cells') {
      const examId = (req.nextUrl.searchParams.get('examId') || '').trim() || undefined;
      const studentId = (req.nextUrl.searchParams.get('studentId') || '').trim() || undefined;
      const includeAllParam = req.nextUrl.searchParams.get('includeAll') === '1';
      const cells = db.listEditedMarkCells({
        examId,
        studentId,
        onlyEditedAfter1h: !includeAllParam,
      });

      return NextResponse.json(
        {
          ok: true,
          cells,
          retentionDays: AUDIT_RETENTION_DAYS,
        },
        { status: 200, headers: { 'Cache-Control': 'no-store, private' } }
      );
    }

    // Full activity & security audit log is restricted to administrators
    if (session.role !== 'admin') {
      return NextResponse.json(
        { ok: false, error: 'Administrator privileges required' },
        { status: 403 }
      );
    }

    const rawCategory = (req.nextUrl.searchParams.get('category') || 'all').trim().toLowerCase();
    const category: AuditCategoryFilter = VALID_CATEGORIES.has(rawCategory as AuditCategoryFilter)
      ? (rawCategory as AuditCategoryFilter)
      : 'all';
    const query = (req.nextUrl.searchParams.get('query') || '').trim().slice(0, 100);
    const actor = (req.nextUrl.searchParams.get('actor') || 'all').trim().slice(0, 64);
    const limitRaw = Number(req.nextUrl.searchParams.get('limit') || '150');
    const limit = Number.isFinite(limitRaw) ? Math.max(10, Math.min(300, Math.floor(limitRaw))) : 150;

    const actions = getActionsForAuditCategory(category) ?? undefined;
    const sinceMs = now - AUDIT_RETENTION_MS;

    const logs = db.listAuditLogsFiltered({
      limit,
      query,
      actor: actor !== 'all' ? actor : undefined,
      actions,
      sinceMs,
    });

    const summary = db.getAuditTrailSummary(sinceMs);

    // Build per-staff 7-day session & work summary from recent 7d logs
    const recentForStaff = db.listAuditLogsFiltered({
      limit: 500,
      sinceMs,
    });
    const staffSummaries = buildStaffSessionSummaries(recentForStaff);

    return NextResponse.json(
      {
        ok: true,
        category,
        actor,
        logs,
        summary,
        staffSummaries,
        totalCount: summary.totalEvents,
        retentionDays: AUDIT_RETENTION_DAYS,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store, private' } }
    );
  } catch (err: unknown) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to load audit trail' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const session = getRequestAuthSession(req);
  if (!session) {
    return NextResponse.json({ ok: false, error: 'Authentication required' }, { status: 401 });
  }
  if (!isSameOriginMutation(req)) {
    return NextResponse.json(
      { ok: false, error: 'Cross-origin mutation rejected' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json().catch(() => null);
    const action = typeof body?.action === 'string' ? body.action.trim() : '';
    const summary = typeof body?.summary === 'string' ? body.summary.trim().slice(0, 200) : '';
    const entityId = typeof body?.entityId === 'string' ? body.entityId.trim().slice(0, 80) : 'export';

    if (!ALLOWED_CLIENT_AUDIT_ACTIONS.has(action) || !summary) {
      return NextResponse.json({ ok: false, error: 'Invalid audit event payload' }, { status: 400 });
    }

    const db = getSchoolDb();
    db.appendAuditLog({
      actor: session.sub,
      role: session.role,
      action,
      entityType: 'export',
      entityId,
      summary,
      source: getMaskedRequestSource(req),
      createdAt: Date.now(),
    });

    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (err: unknown) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to record audit event' },
      { status: 500 }
    );
  }
}
