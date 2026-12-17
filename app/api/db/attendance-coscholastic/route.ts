import { NextRequest, NextResponse } from 'next/server';
import { getAuthSessionSecret, getTeacherProfileByUsername } from '@/lib/auth';
import { getRequestAuthSession, isSameOriginMutation } from '@/lib/auth-server';
import { getSchoolDb } from '@/lib/db';
import { computeStateHmac } from '@/lib/erp-security';
import { applyMarkDeltasToState, type MarkDeltaItem } from '@/lib/marks-delta';
import type { StudentCoScholasticGrades } from '@/lib/report-card-types';
import {
  hydrateServerStateIfCold,
  publishErpEvent,
  withServerStateLock,
} from '@/lib/server-erp-store';

export const dynamic = 'force-dynamic';

const VALID_GRADES = new Set(['', 'A+', 'A', 'B+', 'B', 'C', 'D', 'E']);

function sanitizeGrade(val: unknown): string {
  const clean = typeof val === 'string' ? val.trim().toUpperCase() : '';
  return VALID_GRADES.has(clean) ? clean : '';
}

function sanitizeAttendance(val: unknown): string {
  if (typeof val !== 'string') return '';
  return val.trim().replace(/[^0-9/\s-]/g, '').slice(0, 20);
}

interface AttendanceCoScholasticUpdate {
  studentId: string;
  attendance?: string;
  coScholastic?: Partial<StudentCoScholasticGrades>;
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
    const section = typeof body?.section === 'string' ? body.section.trim() : '';
    const updates = Array.isArray(body?.updates)
      ? (body.updates as AttendanceCoScholasticUpdate[])
      : [];

    if (!section) {
      return NextResponse.json({ ok: false, error: 'section is required' }, { status: 400 });
    }
    if (updates.length === 0 || updates.length > 200) {
      return NextResponse.json(
        { ok: false, error: 'updates array must contain between 1 and 200 students' },
        { status: 400 }
      );
    }

    // RBAC: Admin can edit any section; Teacher must be Class Teacher of this exact section
    if (session.role === 'teacher') {
      const profile = getTeacherProfileByUsername(session.sub);
      const classTeacherOf = (profile?.classTeacherOf || '').trim().toLowerCase();
      if (!classTeacherOf || classTeacherOf !== section.toLowerCase()) {
        return NextResponse.json(
          {
            ok: false,
            error: 'Only administrators or the assigned Class Teacher can bulk-update attendance and co-scholastic grades.',
          },
          { status: 403 }
        );
      }
    } else if (session.role !== 'admin') {
      return NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 });
    }

    return await withServerStateLock(async () => {
      const db = getSchoolDb();
      const existing = (await hydrateServerStateIfCold()) || db.readFullState();
      if (!existing) {
        return NextResponse.json(
          { ok: false, error: 'School database is not initialized.' },
          { status: 400 }
        );
      }

      const sectionStudentIds = new Set(
        (existing.students || [])
          .filter((s) => (s.section || '').trim().toLowerCase() === section.toLowerCase())
          .map((s) => s.id)
      );

      const deltas: MarkDeltaItem[] = [];
      for (const item of updates) {
        const stuId = typeof item?.studentId === 'string' ? item.studentId.trim() : '';
        if (!stuId || !sectionStudentIds.has(stuId)) continue;

        const patch: Record<string, unknown> = {};
        if (item.attendance !== undefined) {
          patch.attendance = sanitizeAttendance(item.attendance);
        }
        if (item.coScholastic && typeof item.coScholastic === 'object') {
          const nextCs: Partial<StudentCoScholasticGrades> = {
            workEd: sanitizeGrade(item.coScholastic.workEd),
            artEd: sanitizeGrade(item.coScholastic.artEd),
            healthPe: sanitizeGrade(item.coScholastic.healthPe),
            discipline: sanitizeGrade(item.coScholastic.discipline),
          };
          const indicatorKeys = [
            'thinkingSkills',
            'socialSkills',
            'emotionalSkills',
            'attitudeTeachers',
            'attitudeSchoolMates',
            'attitudeSchoolProgrammes',
            'attitudeEnvironment',
            'valueSystem',
            'workEdIndicator',
            'artEdIndicator',
            'literaryCreativeSkills',
            'scientificSkills',
            'aestheticPerformingArts',
            'sports',
            'yoga',
          ] as const;
          for (const k of indicatorKeys) {
            const raw = item.coScholastic[k];
            if (typeof raw === 'string') {
              nextCs[k] = raw.trim().slice(0, 240);
            }
          }
          patch.coScholastic = nextCs;
        }

        if (Object.keys(patch).length > 0) {
          deltas.push({
            kind: 'student_patch',
            studentId: stuId,
            patch,
          });
        }
      }

      if (deltas.length === 0) {
        return NextResponse.json(
          { ok: false, error: 'No valid student updates matched the selected section.' },
          { status: 400 }
        );
      }

      const now = Date.now();
      const applied = applyMarkDeltasToState({
        existingState: existing,
        deltas,
        role: 'admin', // already verified admin or exact classTeacherOf above
        nowMs: now,
      });

      const nextStateWithMeta = {
        ...applied.nextState,
        lastModifiedBy: session.sub,
        lastModifiedRole: session.role,
      };
      const integrityHmac = computeStateHmac(nextStateWithMeta, getAuthSessionSecret());

      db.applyMarkDeltas({
        nextState: {
          ...nextStateWithMeta,
          integrityHmac,
        },
        deltas,
        actor: session.sub,
        role: session.role,
      });

      db.appendAuditLog({
        actor: session.sub,
        role: session.role,
        action: 'student.attendance_coscholastic',
        entityType: 'class',
        entityId: section,
        summary: `Updated attendance & co-scholastic grades for ${deltas.length} students in "${section}"`,
        createdAt: now,
      });

      publishErpEvent({
        type: 'erp_update',
        updatedAt: now,
        actor: session.sub,
      });

      return NextResponse.json({
        ok: true,
        updatedCount: deltas.length,
        section,
      });
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to save attendance & co-scholastic grades',
      },
      { status: 500 }
    );
  }
}
