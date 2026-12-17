import { NextRequest, NextResponse } from 'next/server';
import { getRequestAuthSession, isSameOriginMutation } from '@/lib/auth-server';
import { classifyBugDoctorFailure, diagnoseBugWithGemini } from '@/lib/ai-bug-doctor';
import { getSchoolDb } from '@/lib/db';
import { runAllModuleProbes } from '@/lib/db/module-probes';
import { getSelfHealingWatchdogSnapshot } from '@/lib/db/watchdog';

export const dynamic = 'force-dynamic';

/**
 * POST /api/db/bug-doctor
 * Admin-only server-side AI Code Mechanic endpoint.
 * Diagnoses a captured browser/API error or admin-described issue using Gemini
 * and returns root cause, safe immediate steps, and a copy-ready fix prompt.
 */
export async function POST(req: NextRequest) {
  const session = getRequestAuthSession(req);
  if (!session) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }
  if (session.role !== 'admin') {
    return NextResponse.json({ error: 'Administrator privileges required' }, { status: 403 });
  }
  if (!isSameOriginMutation(req)) {
    return NextResponse.json({ error: 'Cross-origin mutation rejected' }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    eventId?: unknown;
    customIssue?: unknown;
    source?: unknown;
    route?: unknown;
    stack?: unknown;
  };

  try {
    const db = getSchoolDb();
    const watchdog = getSelfHealingWatchdogSnapshot();
    const moduleProbes = runAllModuleProbes(db);

    let issueSummary = typeof body.customIssue === 'string' ? body.customIssue.trim() : '';
    let source = typeof body.source === 'string' ? body.source.trim() : 'admin_report';
    let route = typeof body.route === 'string' ? body.route.trim() : '/';
    let stack = typeof body.stack === 'string' ? body.stack.trim() : '';
    let recoveryAction = '';

    if (typeof body.eventId === 'string' && body.eventId.trim()) {
      const matched = watchdog.recentClientRecoveries.find((ev) => ev.id === body.eventId);
      if (matched) {
        issueSummary = issueSummary ? `${issueSummary} | ${matched.message}` : matched.message;
        source = matched.source;
        route = matched.route;
        recoveryAction = matched.recoveryAction;
        stack = matched.stack || stack;
      }
    }

    if (!issueSummary) {
      return NextResponse.json(
        { ok: false, error: 'Enter a bug description or pick a captured error to diagnose.' },
        { status: 400 }
      );
    }

    const diagnosis = await diagnoseBugWithGemini({
      issueSummary,
      source,
      route,
      stack,
      recoveryAction,
      moduleProbes,
    });

    try {
      db.appendAuditLog({
        actor: session.sub,
        role: session.role,
        action: 'bug_doctor.diagnose',
        entityType: 'diagnostics',
        entityId: diagnosis.probableArea.slice(0, 60),
        summary: `AI Bug Doctor diagnosed "${diagnosis.title}" (${diagnosis.severity})`,
        createdAt: Date.now(),
      });
    } catch {}

    return NextResponse.json({
      ok: true,
      diagnosis,
      moduleProbes,
    });
  } catch (err: unknown) {
    const classified = classifyBugDoctorFailure(err);
    return NextResponse.json(
      { ok: false, error: classified.message },
      { status: classified.statusCode }
    );
  }
}
