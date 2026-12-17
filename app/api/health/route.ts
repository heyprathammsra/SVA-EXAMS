import { NextRequest, NextResponse } from 'next/server';
import { getRequestAuthSession } from '@/lib/auth-server';
import { getSchoolDb } from '@/lib/db';
import { discoverLocalLanUrls } from '@/lib/db/backup-archive';
import { getConnectedClientsSummary } from '@/lib/server-erp-store';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const db = getSchoolDb();
    const health = db.getHealth();
    const session = getRequestAuthSession(req);

    // Unauthenticated probes get minimal liveness status without leaking internal paths or counts
    if (!session) {
      return NextResponse.json({
        ok: true,
        provider: health.provider,
        journalMode: health.journalMode,
        initialized: health.initialized,
      });
    }

    const auditQuery = req.nextUrl.searchParams.get('auditQuery') || '';
    const auditAction = req.nextUrl.searchParams.get('auditAction') || 'all';
    const rawLimit = Number(req.nextUrl.searchParams.get('auditLimit') || 30);
    const auditLimit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(5, rawLimit)) : 30;
    const rawSinceHours = Number(req.nextUrl.searchParams.get('auditSinceHours') || 0);
    const sinceMs =
      Number.isFinite(rawSinceHours) && rawSinceHours > 0
        ? Date.now() - Math.min(8760, rawSinceHours) * 60 * 60 * 1000
        : undefined;

    return NextResponse.json({
      ok: true,
      provider: health.provider,
      journalMode: health.journalMode,
      fileSizeBytes: health.fileSizeBytes,
      initialized: health.initialized,
      counts: health.counts,
      updatedAt: health.updatedAt,
      activeAcademicSession: db.getActiveAcademicSession(),
      lanUrls: session.role === 'admin' ? discoverLocalLanUrls() : undefined,
      activeSessions: session.role === 'admin' ? getConnectedClientsSummary() : undefined,
      recentAuditLogs:
        session.role === 'admin'
          ? db.listAuditLogsFiltered({
              limit: auditLimit,
              query: auditQuery,
              action: auditAction,
              sinceMs,
            })
          : undefined,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Database health check failed',
      },
      { status: 500 }
    );
  }
}
