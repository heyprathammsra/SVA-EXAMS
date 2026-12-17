import { NextRequest, NextResponse } from 'next/server';
import { getAuthSessionSecret, getStoredTeacherAccountsForBackup } from '@/lib/auth';
import { getRequestAuthSession, isSameOriginMutation } from '@/lib/auth-server';
import { getSchoolDb } from '@/lib/db';
import {
  buildDefaultPromotionMap,
  planAndBuildNewAcademicSession,
  sanitizeSessionId,
  suggestNextAcademicSessionLabel,
  type SessionRolloverMode,
} from '@/lib/db/academic-sessions';
import { createSafetySnapshot } from '@/lib/db/backup-archive';
import { computeStateHmac } from '@/lib/erp-security';
import { publishErpEvent, withServerStateLock } from '@/lib/server-erp-store';

export const dynamic = 'force-dynamic';

const VALID_MODES = new Set<SessionRolloverMode>(['promote', 'carry_roster', 'fresh_empty']);

export async function GET(req: NextRequest) {
  const session = getRequestAuthSession(req);
  if (!session) {
    return NextResponse.json({ ok: false, error: 'Authentication required' }, { status: 401 });
  }

  try {
    const db = getSchoolDb();
    const inspectSessionId = (req.nextUrl.searchParams.get('inspect') || '').trim();
    if (inspectSessionId) {
      if (session.role !== 'admin') {
        return NextResponse.json(
          { ok: false, error: 'Administrator privileges required to inspect archived sessions' },
          { status: 403 }
        );
      }
      const sessions = db.listAcademicSessions();
      const targetMeta = sessions.find((s) => s.sessionId === inspectSessionId);
      if (!targetMeta) {
        return NextResponse.json(
          { ok: false, error: 'Selected academic session was not found' },
          { status: 404 }
        );
      }
      const archivedState = db.readAcademicSessionState(inspectSessionId);
      if (!archivedState) {
        return NextResponse.json(
          { ok: false, error: 'No archived snapshot data available for this session' },
          { status: 404 }
        );
      }

      const q = (req.nextUrl.searchParams.get('q') || '').trim().toLowerCase();
      const classCounts: Record<string, number> = {};
      for (const st of archivedState.students || []) {
        classCounts[st.section] = (classCounts[st.section] || 0) + 1;
      }

      const matchingStudents = (archivedState.students || [])
        .filter((st) => {
          if (!q) return true;
          return (
            st.name.toLowerCase().includes(q) ||
            st.rollNo.toLowerCase().includes(q) ||
            st.section.toLowerCase().includes(q) ||
            (st.fatherName || '').toLowerCase().includes(q)
          );
        })
        .slice(0, 120)
        .map((st) => ({
          id: st.id,
          rollNo: st.rollNo,
          name: st.name,
          section: st.section,
          fatherName: st.fatherName || '',
          dob: st.dob || '',
          attendance: st.attendance || '',
        }));

      const exams = Object.entries(archivedState.examConfigs || {}).map(([id, cfg]) => ({
        id,
        name: cfg.name || cfg.code || id,
        subjectCount: (cfg.subjects || []).length,
        markedStudents: Object.keys(archivedState.examMarksStore?.[id] || {}).length,
      }));

      return NextResponse.json(
        {
          ok: true,
          inspection: {
            meta: targetMeta,
            classes: (archivedState.classes || []).map((c) => ({
              id: c.id,
              grade: c.grade,
              section: c.section,
              studentCount: classCounts[c.section] || 0,
            })),
            exams,
            totalStudents: (archivedState.students || []).length,
            students: matchingStudents,
          },
        },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const sessions = db.listAcademicSessions();
    const activeSession = db.getActiveAcademicSession();
    const state = db.readFullState();
    const classes = state?.classes || [];
    const defaultPromotionMap = buildDefaultPromotionMap(classes);

    return NextResponse.json(
      {
        ok: true,
        activeSession,
        suggestedNextLabel: suggestNextAcademicSessionLabel(activeSession.label),
        sessions,
        classes,
        defaultPromotionMap,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err: unknown) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to load academic sessions',
      },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const session = getRequestAuthSession(req);
  if (!session) {
    return NextResponse.json({ ok: false, error: 'Authentication required' }, { status: 401 });
  }
  if (session.role !== 'admin') {
    return NextResponse.json(
      { ok: false, error: 'Administrator privileges required to manage academic sessions' },
      { status: 403 }
    );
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

    if (action === 'preview' || action === 'create') {
      const rawLabel = typeof body?.label === 'string' ? body.label.trim() : '';
      if (!rawLabel || rawLabel.length < 3 || rawLabel.length > 64) {
        return NextResponse.json(
          { ok: false, error: 'Please enter a valid academic session name (e.g. 2026-2027).' },
          { status: 400 }
        );
      }

      const mode: SessionRolloverMode = VALID_MODES.has(body?.mode) ? body.mode : 'promote';
      const clearMarks = body?.clearMarks !== false;
      const startDate = typeof body?.startDate === 'string' ? body.startDate.trim().slice(0, 24) : '';
      const endDate = typeof body?.endDate === 'string' ? body.endDate.trim().slice(0, 24) : '';
      const rawMap =
        body?.promotionMap && typeof body.promotionMap === 'object'
          ? (body.promotionMap as Record<string, string | null>)
          : undefined;

      return await withServerStateLock(async () => {
        const db = getSchoolDb();
        const currentState = db.readFullState();
        if (!currentState) {
          return NextResponse.json(
            { ok: false, error: 'School database is not initialized yet.' },
            { status: 400 }
          );
        }

        const targetSessionId = sanitizeSessionId(rawLabel);
        const existingSessions = db.listAcademicSessions();
        const duplicate = existingSessions.find(
          (s) =>
            s.sessionId.toLowerCase() === targetSessionId.toLowerCase() ||
            s.label.toLowerCase() === rawLabel.toLowerCase()
        );
        if (duplicate) {
          return NextResponse.json(
            { ok: false, error: `Academic session "${rawLabel}" already exists.` },
            { status: 409 }
          );
        }

        const planned = planAndBuildNewAcademicSession({
          sourceState: currentState,
          label: rawLabel,
          mode,
          promotionMap: rawMap,
          clearMarks,
          actor: session.sub,
          nowMs: Date.now(),
        });

        if (action === 'preview') {
          return NextResponse.json({ ok: true, preview: planned.preview });
        }

        // 1. Save automatic safety checkpoint before session rollover
        await createSafetySnapshot({
          db,
          teachers: getStoredTeacherAccountsForBackup(),
          reason: `Before New Session ${rawLabel}`,
          actor: session.sub,
          nowMs: Date.now(),
        });

        // 2. Archive current live session's complete state so it can be revisited anytime
        const currentActive = db.getActiveAcademicSession();
        db.saveAcademicSessionArchive(
          {
            sessionId: currentActive.sessionId,
            label: currentActive.label,
            startDate: currentActive.startDate,
            endDate: currentActive.endDate,
            isActive: false,
            isArchived: true,
          },
          { ...currentState, academicSession: currentActive.label }
        );

        // 3. Write new session state to live SQLite tables & register as active session
        const nextState = {
          ...planned.nextState,
          integrityHmac: computeStateHmac(planned.nextState, getAuthSessionSecret()),
        };
        db.writeFullState(nextState);
        const createdSession = db.saveAcademicSessionArchive(
          {
            sessionId: targetSessionId,
            label: rawLabel,
            startDate,
            endDate,
            isActive: true,
            isArchived: false,
          },
          nextState
        );

        db.appendAuditLog({
          actor: session.sub,
          role: session.role,
          action: 'academic.session_create',
          entityType: 'academic_session',
          entityId: createdSession.sessionId,
          summary: `Created & activated session "${rawLabel}" (${mode}: ${planned.preview.resultingStudentsCount} students, ${planned.preview.graduatedCount} graduated)`,
          createdAt: Date.now(),
        });

        publishErpEvent({
          type: 'erp_update',
          updatedAt: Date.now(),
          actor: session.sub,
        });

        return NextResponse.json({
          ok: true,
          activeSession: createdSession,
          sessions: db.listAcademicSessions(),
          preview: planned.preview,
        });
      });
    }

    if (action === 'switch') {
      const targetSessionId = typeof body?.sessionId === 'string' ? body.sessionId.trim() : '';
      if (!targetSessionId) {
        return NextResponse.json({ ok: false, error: 'sessionId is required' }, { status: 400 });
      }

      return await withServerStateLock(async () => {
        const db = getSchoolDb();
        const currentActive = db.getActiveAcademicSession();
        if (currentActive.sessionId === targetSessionId) {
          return NextResponse.json({
            ok: true,
            activeSession: currentActive,
            sessions: db.listAcademicSessions(),
          });
        }

        const targetSummary = db
          .listAcademicSessions()
          .find((s) => s.sessionId === targetSessionId);
        if (!targetSummary) {
          return NextResponse.json(
            { ok: false, error: 'Target academic session not found.' },
            { status: 404 }
          );
        }

        const targetState = db.readAcademicSessionState(targetSessionId);
        if (!targetState) {
          return NextResponse.json(
            { ok: false, error: 'Archived state for this session is unavailable.' },
            { status: 400 }
          );
        }

        const currentState = db.readFullState();
        if (currentState) {
          // Persist latest live changes back into the outgoing session archive before switching
          db.saveAcademicSessionArchive(
            {
              sessionId: currentActive.sessionId,
              label: currentActive.label,
              startDate: currentActive.startDate,
              endDate: currentActive.endDate,
              isActive: false,
              isArchived: true,
            },
            { ...currentState, academicSession: currentActive.label }
          );
        }

        const restoredBase = {
          ...targetState,
          academicSession: targetSummary.label,
          updatedAt: Date.now(),
          lastModifiedBy: session.sub,
          lastModifiedRole: session.role,
        };
        const restoredState = {
          ...restoredBase,
          integrityHmac: computeStateHmac(restoredBase, getAuthSessionSecret()),
        };
        db.writeFullState(restoredState);
        const activated = db.setActiveAcademicSession(targetSessionId);

        db.appendAuditLog({
          actor: session.sub,
          role: session.role,
          action: 'academic.session_switch',
          entityType: 'academic_session',
          entityId: targetSessionId,
          summary: `Switched active academic session from "${currentActive.label}" to "${targetSummary.label}"`,
          createdAt: Date.now(),
        });

        publishErpEvent({
          type: 'erp_update',
          updatedAt: Date.now(),
          actor: session.sub,
        });

        return NextResponse.json({
          ok: true,
          activeSession: activated,
          sessions: db.listAcademicSessions(),
        });
      });
    }

    if (action === 'rename') {
      const targetSessionId = typeof body?.sessionId === 'string' ? body.sessionId.trim() : '';
      const nextLabel = typeof body?.label === 'string' ? body.label.trim() : '';
      const startDate = typeof body?.startDate === 'string' ? body.startDate.trim() : undefined;
      const endDate = typeof body?.endDate === 'string' ? body.endDate.trim() : undefined;
      if (!targetSessionId || !nextLabel || nextLabel.length < 3) {
        return NextResponse.json(
          { ok: false, error: 'sessionId and valid label are required' },
          { status: 400 }
        );
      }

      return await withServerStateLock(async () => {
        const db = getSchoolDb();
        const existing = db.listAcademicSessions().find((s) => s.sessionId === targetSessionId);
        if (!existing) {
          return NextResponse.json({ ok: false, error: 'Session not found' }, { status: 404 });
        }
        if (existing.isActive) {
          db.setActiveAcademicSession(targetSessionId, { label: nextLabel, startDate, endDate });
        } else {
          db.saveAcademicSessionArchive(
            {
              sessionId: existing.sessionId,
              label: nextLabel,
              startDate: startDate ?? existing.startDate,
              endDate: endDate ?? existing.endDate,
              isActive: false,
              isArchived: existing.isArchived,
            },
            null
          );
        }
        db.appendAuditLog({
          actor: session.sub,
          role: session.role,
          action: 'academic.session_rename',
          entityType: 'academic_session',
          entityId: targetSessionId,
          summary: `Renamed academic session "${existing.label}" to "${nextLabel}"`,
          createdAt: Date.now(),
        });
        publishErpEvent({ type: 'erp_update', updatedAt: Date.now(), actor: session.sub });
        return NextResponse.json({
          ok: true,
          activeSession: db.getActiveAcademicSession(),
          sessions: db.listAcademicSessions(),
        });
      });
    }

    if (action === 'delete') {
      const targetSessionId = typeof body?.sessionId === 'string' ? body.sessionId.trim() : '';
      if (!targetSessionId) {
        return NextResponse.json({ ok: false, error: 'sessionId is required' }, { status: 400 });
      }

      return await withServerStateLock(async () => {
        const db = getSchoolDb();
        const deleted = db.deleteAcademicSession(targetSessionId);
        if (!deleted) {
          return NextResponse.json(
            { ok: false, error: 'Cannot delete the active session or unknown session.' },
            { status: 400 }
          );
        }
        db.appendAuditLog({
          actor: session.sub,
          role: session.role,
          action: 'academic.session_delete',
          entityType: 'academic_session',
          entityId: targetSessionId,
          summary: `Deleted archived academic session "${targetSessionId}"`,
          createdAt: Date.now(),
        });
        return NextResponse.json({
          ok: true,
          activeSession: db.getActiveAcademicSession(),
          sessions: db.listAcademicSessions(),
        });
      });
    }

    return NextResponse.json(
      { ok: false, error: 'Unsupported session action. Expected preview, create, switch, rename, or delete.' },
      { status: 400 }
    );
  } catch (err: unknown) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Academic session operation failed',
      },
      { status: 500 }
    );
  }
}
