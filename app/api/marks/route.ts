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
import type { EditedMarkCellRecord } from '@/lib/db/adapter';
import { ensureDailyAutoSnapshot } from '@/lib/db/backup-archive';
import { computeStateHmac } from '@/lib/erp-security';
import { applyMarkDeltasToState, MarkDeltaItem } from '@/lib/marks-delta';
import { canUserEditCoScholasticExam, isCoScholasticSpecialist } from '@/lib/teacher-permissions';
import {
  applyMarkDeltasToServerDb,
  getLocalServerSyncStatus,
  hydrateServerStateIfCold,
  publishErpEvent,
  withServerStateLock,
} from '@/lib/server-erp-store';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const session = getRequestAuthSession(req);
  if (!session) {
    return NextResponse.json(
      { success: false, error: 'Authentication required' },
      { status: 401 }
    );
  }
  if (!isSameOriginMutation(req)) {
    return NextResponse.json(
      { success: false, error: 'Cross-origin mutation rejected' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || !Array.isArray(body.deltas)) {
      return NextResponse.json(
        { success: false, error: 'Invalid mark delta payload' },
        { status: 400 }
      );
    }

    const deltas = body.deltas as MarkDeltaItem[];
    if (deltas.length === 0) {
      return NextResponse.json(
        { success: false, error: 'No mark deltas provided' },
        { status: 400 }
      );
    }

    const outcome = await withServerStateLock(async () => {
      const existing = await hydrateServerStateIfCold();
      if (!existing || !existing.initialized) {
        return { missingState: true as const };
      }

      const teacherProfile =
        session.role === 'teacher' ? getTeacherProfileByUsername(session.sub) : null;

      if (session.role === 'teacher') {
        const lockedExams = new Set(getSchoolDb().getLockedExamIds());
        const isSpecialist = isCoScholasticSpecialist(teacherProfile);

        for (const d of deltas) {
          if (isSpecialist && d.kind === 'student_patch') {
            const targetExamId =
              (typeof d.examId === 'string' && d.examId.trim()) || existing.selectedExam || '';
            if (targetExamId && lockedExams.has(targetExamId)) {
              return {
                missingState: false as const,
                lockedExamId: targetExamId,
                appliedCount: 0,
                rejectedCount: deltas.length,
                updatedAt: existing.updatedAt,
                dirtyExams: [] as string[],
              };
            }
            if (
              !canUserEditCoScholasticExam({
                examId: targetExamId,
                liveExamId: existing.liveExamId,
                liveCoScholasticExamIds: existing.liveCoScholasticExamIds,
                examConfigs: existing.examConfigs,
                role: 'teacher',
                profile: teacherProfile,
              })
            ) {
              return {
                missingState: false as const,
                lockedExamId: targetExamId || 'none',
                notLiveCoScholasticError: `Exam "${targetExamId || 'Selected'}" is not an open Live SA exam for Page 3 remarks.`,
                appliedCount: 0,
                rejectedCount: deltas.length,
                updatedAt: existing.updatedAt,
                dirtyExams: [] as string[],
              };
            }
          }

          if (
            lockedExams.size > 0 &&
            (d.kind === 'subject_mark' ||
              d.kind === 'internal_breakdown' ||
              d.kind === 'student_remark')
          ) {
            const targetExamId = ('examId' in d && d.examId ? d.examId : existing.selectedExam) || '';
            if (targetExamId && lockedExams.has(targetExamId)) {
              return {
                missingState: false as const,
                lockedExamId: targetExamId,
                appliedCount: 0,
                rejectedCount: deltas.length,
                updatedAt: existing.updatedAt,
                dirtyExams: [] as string[],
              };
            }
          }
        }
      }

      const applied = applyMarkDeltasToState({
        existingState: existing,
        deltas,
        role: session.role,
        teacherProfile,
        nowMs: Date.now(),
      });

      if (applied.appliedCount === 0) {
        return {
          missingState: false as const,
          appliedCount: 0,
          rejectedCount: applied.rejectedCount,
          updatedAt: existing.updatedAt,
          dirtyExams: [] as string[],
        };
      }

      const stateToPersist = {
        ...applied.nextState,
        lastModifiedBy: session.sub,
        lastModifiedRole: session.role,
        integrityHmac: computeStateHmac(applied.nextState, getAuthSessionSecret()),
      };

      const source = getMaskedRequestSource(req);
      const editedCells: EditedMarkCellRecord[] = await applyMarkDeltasToServerDb({
        nextState: stateToPersist,
        deltas,
        actor: session.sub,
        role: session.role,
        source,
      });

      return {
        missingState: false as const,
        appliedCount: applied.appliedCount,
        rejectedCount: applied.rejectedCount,
        updatedAt: stateToPersist.updatedAt,
        dirtyExams: applied.dirtyExams,
        editedCells,
        appliedSanitizedDeltas: applied.appliedSanitizedDeltas,
      };
    });

    if (outcome.missingState) {
      return NextResponse.json(
        { success: false, error: 'Server state not initialized yet', needsFullSync: true },
        { status: 409 }
      );
    }

    if ('lockedExamId' in outcome && outcome.lockedExamId) {
      return NextResponse.json(
        {
          success: false,
          lockedExamId: outcome.lockedExamId,
          error:
            ('notLiveCoScholasticError' in outcome && outcome.notLiveCoScholasticError) ||
            `Exam "${outcome.lockedExamId}" is locked by the administrator. Marks and remarks cannot be modified.`,
        },
        { status: 423 }
      );
    }

    if (outcome.appliedCount === 0) {
      return NextResponse.json(
        {
          success: false,
          appliedCount: 0,
          rejectedCount: outcome.rejectedCount,
          error: 'No authorized changes in delta payload',
        },
        { status: 403 }
      );
    }

    // Non-blocking once-per-24h safety checkpoint (deferred off request path; teachers loaded lazily only once/day)
    setImmediate(() => {
      void ensureDailyAutoSnapshot({
        db: getSchoolDb(),
        teachers: () => getStoredTeacherAccountsForBackup(),
        actor: session.sub,
      }).catch(() => {});
    });

    const sanitizedDeltas =
      'appliedSanitizedDeltas' in outcome && Array.isArray(outcome.appliedSanitizedDeltas)
        ? outcome.appliedSanitizedDeltas
        : [];
    const broadcastDeltas =
      outcome.rejectedCount === 0 &&
      sanitizedDeltas.length > 0 &&
      sanitizedDeltas.length === deltas.length &&
      sanitizedDeltas.length <= 40
        ? sanitizedDeltas
        : undefined;

    publishErpEvent({
      type: 'erp_update',
      updatedAt: outcome.updatedAt,
      dirtyExams: outcome.dirtyExams,
      actor: session.sub,
      ...(broadcastDeltas ? { deltas: broadcastDeltas } : {}),
    });

    const syncStatus = getLocalServerSyncStatus(outcome.updatedAt);

    return NextResponse.json({
      success: true,
      updatedAt: outcome.updatedAt,
      appliedCount: outcome.appliedCount,
      rejectedCount: outcome.rejectedCount,
      dirtyExams: outcome.dirtyExams,
      editedCells: 'editedCells' in outcome ? outcome.editedCells : [],
      syncStatus,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to persist mark delta' },
      { status: 500 }
    );
  }
}
