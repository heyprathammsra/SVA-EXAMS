import { NextRequest, NextResponse } from 'next/server';
import { getRequestAuthSession, isSameOriginMutation } from '@/lib/auth-server';
import { getSchoolDb } from '@/lib/db';
import { runAllModuleProbes } from '@/lib/db/module-probes';
import {
  executeManagedAutoRepair,
  getSelfHealingWatchdogSnapshot,
  recordClientRecoveryEvent,
} from '@/lib/db/watchdog';
import { publishErpEvent, withServerStateLock } from '@/lib/server-erp-store';

export const dynamic = 'force-dynamic';

/**
 * GET /api/db/auto-repair
 * Admin-only endpoint returning live 24/7 self-healing watchdog status, repair history,
 * recent client auto-recoveries, optional dry-run scan (`?scan=1`), and optional
 * 9-module live health probes (`?probes=1`).
 */
export async function GET(req: NextRequest) {
  const session = getRequestAuthSession(req);
  if (!session) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }
  if (session.role !== 'admin') {
    return NextResponse.json({ error: 'Administrator privileges required' }, { status: 403 });
  }

  try {
    const db = getSchoolDb();
    const shouldScan = req.nextUrl.searchParams.get('scan') === '1';
    const shouldProbe = req.nextUrl.searchParams.get('probes') === '1';
    let scanReport = null;

    if (shouldScan) {
      scanReport = await executeManagedAutoRepair({
        db,
        actor: session.sub,
        role: session.role,
        reason: 'admin_diagnostic_scan',
        dryRun: true,
        optimizeWal: false,
      });
    }

    const moduleProbes = shouldProbe ? runAllModuleProbes(db) : null;

    return NextResponse.json({
      ok: true,
      watchdog: getSelfHealingWatchdogSnapshot(),
      ...(scanReport ? { report: scanReport } : {}),
      ...(moduleProbes ? { moduleProbes } : {}),
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to load self-healing status',
      },
      { status: 500 }
    );
  }
}

/**
 * POST /api/db/auto-repair
 * - `{ action: 'report_client_error', ... }` (any authenticated staff member, same-origin):
 *   Safely logs an automatic browser crash/cache/chunk/API self-healing recovery event.
 * - `{ action: 'repair' | 'scan' | 'probes' }` (admin-only, same-origin):
 *   Runs the full server-side self-healing engine inside `withServerStateLock`
 *   (with automatic pre-repair safety snapshot before mutating SQLite).
 */
export async function POST(req: NextRequest) {
  const session = getRequestAuthSession(req);
  if (!session) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }
  if (!isSameOriginMutation(req)) {
    return NextResponse.json({ error: 'Cross-origin mutation rejected' }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    action?: string;
    source?: unknown;
    message?: unknown;
    recoveryAction?: unknown;
    route?: unknown;
    stack?: unknown;
  };

  const action = typeof body?.action === 'string' ? body.action.trim() : 'repair';

  if (action === 'report_client_error') {
    try {
      const db = getSchoolDb();
      const result = recordClientRecoveryEvent({
        db,
        actor: session.sub,
        role: session.role,
        source: body.source,
        message: body.message,
        recoveryAction: body.recoveryAction,
        route: body.route,
        stack: body.stack,
      });
      return NextResponse.json({
        ok: true,
        recorded: result.recorded,
        rateLimited: Boolean(result.rateLimited),
      });
    } catch {
      return NextResponse.json({ ok: false, error: 'Could not record client recovery event' }, { status: 500 });
    }
  }

  if (session.role !== 'admin') {
    return NextResponse.json({ error: 'Administrator privileges required' }, { status: 403 });
  }

  if (action === 'probes') {
    try {
      const db = getSchoolDb();
      const moduleProbes = runAllModuleProbes(db);
      return NextResponse.json({
        ok: moduleProbes.ok,
        moduleProbes,
        watchdog: getSelfHealingWatchdogSnapshot(),
      });
    } catch (err: unknown) {
      return NextResponse.json(
        { ok: false, error: err instanceof Error ? err.message : 'Module probes failed' },
        { status: 500 }
      );
    }
  }

  const dryRun = action === 'scan';

  try {
    const db = getSchoolDb();
    const report = await withServerStateLock(async () =>
      executeManagedAutoRepair({
        db,
        actor: session.sub,
        role: session.role,
        reason: dryRun ? 'admin_manual_scan' : 'admin_manual_repair',
        dryRun,
        optimizeWal: !dryRun,
        cleanOrphanedMedia: true,
      })
    );

    if (!dryRun && (report.stateRepaired || report.teachersRepaired)) {
      const now = Date.now();
      if (report.stateRepaired) {
        publishErpEvent({
          type: 'erp_update',
          updatedAt: now,
          actor: session.sub,
        });
      }
      if (report.teachersRepaired) {
        publishErpEvent({
          type: 'users_update',
          updatedAt: now,
        });
      }
    }

    const moduleProbes = runAllModuleProbes(db);

    return NextResponse.json({
      ok: report.ok,
      report,
      moduleProbes,
      watchdog: getSelfHealingWatchdogSnapshot(),
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Auto-repair execution failed',
      },
      { status: 500 }
    );
  }
}
