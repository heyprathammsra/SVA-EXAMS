import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  getAuthSessionSecret,
  getStoredTeacherAccountsForBackup,
  getTeacherProfileByUsername,
} from '@/lib/auth';
import {
  getMaskedRequestSource,
  getRequestAuthSession,
  isSameOriginMutation,
} from '@/lib/auth-server';
import { getSchoolDb } from '@/lib/db';
import { createSafetySnapshot, ensureDailyAutoSnapshot } from '@/lib/db/backup-archive';
import { PersistedErpState } from '@/lib/erp-persistence';
import { computeStateHmac, sanitizeAndValidateErpState } from '@/lib/erp-security';
import { isStaleBaseUpdatedAt, resolveDirtyExamWriteScope } from '@/lib/erp-state-guard';
import { buildProjectedStateJson } from '@/lib/erp-state-projection';
import {
  isCoScholasticSpecialist,
  TeacherProfile,
} from '@/lib/teacher-permissions';
import {
  deleteServerStateFile,
  getLocalServerSyncStatus,
  getServerStateVersion,
  hydrateServerStateIfCold,
  publishErpEvent,
  readServerStateWithJson,
  withServerStateLock,
  writeServerStateFile,
} from '@/lib/server-erp-store';

export const dynamic = 'force-dynamic';

function buildErpStateEtag(params: {
  updatedAt: number;
  role: string;
  teacherProfile: unknown;
  slim: boolean;
}): string {
  const { updatedAt, role, teacherProfile, slim } = params;
  const modeTag = slim ? 's' : 'f';
  if (role === 'teacher') {
    const profileHash = createHash('sha256')
      .update(teacherProfile ? JSON.stringify(teacherProfile) : 'null')
      .digest('hex')
      .slice(0, 12);
    return `W/"erp-${updatedAt}-${modeTag}-t-${profileHash}"`;
  }
  return `W/"erp-${updatedAt}-${modeTag}-a"`;
}

function buildCachedStateResponse(params: {
  stateJson: string;
  role: string;
  teacherProfile: unknown;
  syncStatus: unknown;
  etag: string;
  templatesOmitted: boolean;
}): NextResponse {
  const body = `{"exists":true,"templatesOmitted":${params.templatesOmitted ? 'true' : 'false'},"state":${params.stateJson},"role":${JSON.stringify(
    params.role
  )},"teacherProfile":${JSON.stringify(params.teacherProfile)},"syncStatus":${JSON.stringify(
    params.syncStatus
  )}}`;
  return new NextResponse(body, {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ETag: params.etag,
      'Cache-Control': 'no-cache, private',
    },
  });
}

export async function GET(req: NextRequest) {
  const session = getRequestAuthSession(req);
  if (!session) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  const slim = req.nextUrl.searchParams.get('slim') === '1';

  try {
    const teacherProfile =
      session.role === 'teacher' ? getTeacherProfileByUsername(session.sub) : null;
    const version = getServerStateVersion();

    if (version.initialized && version.updatedAt > 0) {
      const etag = buildErpStateEtag({
        updatedAt: version.updatedAt,
        role: session.role,
        teacherProfile,
        slim,
      });
      const ifNoneMatch = req.headers.get('if-none-match')?.trim();
      const sinceParam = req.nextUrl.searchParams.get('since');
      const sinceNum = sinceParam ? Number(sinceParam) : NaN;
      const sinceMatchesAdmin =
        session.role === 'admin' &&
        Number.isFinite(sinceNum) &&
        sinceNum > 0 &&
        sinceNum >= version.updatedAt;

      if (ifNoneMatch === etag || sinceMatchesAdmin) {
        return new NextResponse(null, {
          status: 304,
          headers: {
            ETag: etag,
            'Cache-Control': 'no-cache, private',
          },
        });
      }

      const loaded = await readServerStateWithJson();
      const syncStatus = getLocalServerSyncStatus(loaded?.state.updatedAt ?? version.updatedAt);

      if (!loaded) {
        return NextResponse.json({
          exists: false,
          state: null,
          role: session.role,
          teacherProfile,
          syncStatus,
        });
      }

      const projected = buildProjectedStateJson({
        state: loaded.state,
        stateJson: loaded.stateJson,
        role: session.role,
        teacherProfile,
        slim,
      });

      return buildCachedStateResponse({
        stateJson: projected.stateJson,
        role: session.role,
        teacherProfile,
        syncStatus,
        etag,
        templatesOmitted: projected.templatesOmitted,
      });
    }

    const loaded = await readServerStateWithJson();
    const syncStatus = getLocalServerSyncStatus(loaded?.state.updatedAt);

    if (!loaded) {
      return NextResponse.json({
        exists: false,
        state: null,
        role: session.role,
        teacherProfile,
        syncStatus,
      });
    }

    const etag = buildErpStateEtag({
      updatedAt: loaded.state.updatedAt || 0,
      role: session.role,
      teacherProfile,
      slim,
    });
    const projected = buildProjectedStateJson({
      state: loaded.state,
      stateJson: loaded.stateJson,
      role: session.role,
      teacherProfile,
      slim,
    });
    return buildCachedStateResponse({
      stateJson: projected.stateJson,
      role: session.role,
      teacherProfile,
      syncStatus,
      etag,
      templatesOmitted: projected.templatesOmitted,
    });
  } catch {
    const teacherProfile =
      session.role === 'teacher' ? getTeacherProfileByUsername(session.sub) : null;
    return NextResponse.json(
      {
        exists: false,
        state: null,
        role: session.role,
        teacherProfile,
        syncStatus: getLocalServerSyncStatus(null),
      },
      { status: 200 }
    );
  }
}

export async function POST(req: NextRequest) {
  const session = getRequestAuthSession(req);
  if (!session) {
    return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
  }
  if (!isSameOriginMutation(req)) {
    return NextResponse.json(
      { success: false, error: 'Cross-origin mutation rejected' },
      { status: 403 }
    );
  }
  const routeTeacherProfile =
    session.role === 'teacher' ? getTeacherProfileByUsername(session.sub) : null;
  if (session.role === 'teacher' && isCoScholasticSpecialist(routeTeacherProfile)) {
    return NextResponse.json(
      {
        success: false,
        error: 'Specialist teachers update Page 3 remarks via delta sync only.',
      },
      { status: 403 }
    );
  }
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { success: false, error: 'Invalid ERP state payload' },
        { status: 400 }
      );
    }

    const incomingState = body.state && typeof body.state === 'object' ? body.state : body;

    if (
      !incomingState ||
      typeof incomingState.examConfigs !== 'object' ||
      !Array.isArray(incomingState.students) ||
      typeof incomingState.examMarksStore !== 'object' ||
      typeof incomingState.examBreakdownsStore !== 'object'
    ) {
      return NextResponse.json(
        { success: false, error: 'Malformed ERP state structure' },
        { status: 400 }
      );
    }

    const explicitDirtyExams = Array.isArray(body.dirtyExams)
      ? body.dirtyExams.filter((x: unknown): x is string => typeof x === 'string')
      : null;
    const writeScope = resolveDirtyExamWriteScope(explicitDirtyExams);
    const dirtyExams =
      explicitDirtyExams ??
      (typeof incomingState.selectedExam === 'string' ? [incomingState.selectedExam] : []);
    const forceOverwrite = Boolean(body.forceOverwrite);

    const countNonNullMarks = (stateObj: PersistedErpState): number => {
      let count = 0;
      for (const byStudent of Object.values(stateObj.examMarksStore || {})) {
        for (const subMarks of Object.values(byStudent || {})) {
          for (const val of Object.values(subMarks || {})) {
            if (val !== null && val !== undefined) {
              count += 1;
            }
          }
        }
      }
      return count;
    };

    const outcome = await withServerStateLock(async () => {
      const existingParsed = await hydrateServerStateIfCold();

      if (
        !forceOverwrite &&
        existingParsed &&
        existingParsed.students.length > 0 &&
        incomingState.students.length === 0
      ) {
        return {
          conflict: true as const,
          serverUpdatedAt: existingParsed.updatedAt,
          error: 'Blocked empty roster overwrite of populated school database.',
        };
      }

      if (
        !forceOverwrite &&
        existingParsed &&
        isStaleBaseUpdatedAt({
          baseUpdatedAt: body.baseUpdatedAt,
          serverUpdatedAt: existingParsed.updatedAt,
        })
      ) {
        return {
          conflict: true as const,
          serverUpdatedAt: existingParsed.updatedAt,
          error: 'Newer school records exist on the server. Refreshing latest data.',
        };
      }

      const teacherProfile =
        session.role === 'teacher' ? getTeacherProfileByUsername(session.sub) : null;

      const nowMs = Math.max(
        Date.now(),
        (existingParsed?.updatedAt || 0) + 1,
        typeof incomingState.updatedAt === 'number' ? incomingState.updatedAt : 0
      );

      const sanitizedState = sanitizeAndValidateErpState(
        incomingState as PersistedErpState,
        existingParsed,
        session.role,
        nowMs,
        teacherProfile,
        { writeScope }
      );

      if (existingParsed) {
        const prevMarksCount = countNonNullMarks(existingParsed);
        const nextMarksCount = countNonNullMarks(sanitizedState);
        if (prevMarksCount > 0 && nextMarksCount < prevMarksCount) {
          try {
            await createSafetySnapshot({
              db: getSchoolDb(),
              teachers: getStoredTeacherAccountsForBackup(),
              reason: 'Pre-Save Auto Checkpoint',
              actor: session.sub,
            });
          } catch {
            // Non-blocking pre-loss checkpoint
          }
        }
      }

      const stateToPersist = {
        ...sanitizedState,
        lastModifiedBy: session.sub,
        lastModifiedRole: session.role,
        integrityHmac: computeStateHmac(sanitizedState, getAuthSessionSecret()),
      };

      const maskedSource = getMaskedRequestSource(req);
      await writeServerStateFile(stateToPersist, {
        actor: session.sub,
        role: session.role,
        source: maskedSource,
      });

      try {
        const db = getSchoolDb();
        db.appendAuditLog({
          actor: session.sub,
          role: session.role,
          action: 'erp_state.save',
          entityType: 'erp_state',
          entityId: sanitizedState.selectedExam || 'default',
          summary: `Saved school records (${sanitizedState.students.length} students, ${Object.keys(sanitizedState.examConfigs).length} exams)`,
          source: maskedSource,
          createdAt: nowMs,
        });
        await ensureDailyAutoSnapshot({
          db,
          teachers: getStoredTeacherAccountsForBackup(),
          actor: session.sub,
          nowMs,
        });
      } catch {
        // Non-blocking audit log & daily auto checkpoint
      }

      return {
        conflict: false as const,
        updatedAt: sanitizedState.updatedAt,
      };
    });

    if (outcome.conflict) {
      return NextResponse.json(
        {
          success: false,
          conflict: true,
          serverUpdatedAt: outcome.serverUpdatedAt,
          error: outcome.error,
        },
        { status: 409 }
      );
    }

    const result = outcome.updatedAt;

    publishErpEvent({
      type: 'erp_update',
      updatedAt: result,
      dirtyExams,
      actor: session.sub,
    });

    const syncStatus = getLocalServerSyncStatus(result);

    return NextResponse.json({
      success: true,
      updatedAt: result,
      syncStatus,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to persist ERP state' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const session = getRequestAuthSession(req);
  if (!session) {
    return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
  }
  if (session.role !== 'admin') {
    return NextResponse.json(
      { success: false, error: 'Administrator privileges required to reset storage' },
      { status: 403 }
    );
  }
  if (!isSameOriginMutation(req)) {
    return NextResponse.json(
      { success: false, error: 'Cross-origin mutation rejected' },
      { status: 403 }
    );
  }
  let safetySnapshotId: string | null = null;
  try {
    const db = getSchoolDb();
    try {
      const snap = await createSafetySnapshot({
        db,
        teachers: getStoredTeacherAccountsForBackup(),
        reason: 'Pre-Reset Auto Backup',
        actor: session.sub,
      });
      safetySnapshotId = snap.id;
    } catch {
      // Non-blocking if database was already empty
    }

    await deleteServerStateFile();
    try {
      db.appendAuditLog({
        actor: session.sub,
        role: session.role,
        action: 'erp_state.reset',
        entityType: 'erp_state',
        entityId: safetySnapshotId || 'all',
        summary: safetySnapshotId
          ? `Administrator reset local school ERP records (auto checkpoint ${safetySnapshotId} saved)`
          : 'Administrator cleared local school ERP records',
        source: getMaskedRequestSource(req),
        createdAt: Date.now(),
      });
    } catch {}
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to clear ERP state' },
      { status: 500 }
    );
  }

  publishErpEvent({
    type: 'erp_update',
    updatedAt: Date.now(),
    actor: session.sub,
  });

  return NextResponse.json({
    success: true,
    safetySnapshotId,
    syncStatus: getLocalServerSyncStatus(null),
  });
}
