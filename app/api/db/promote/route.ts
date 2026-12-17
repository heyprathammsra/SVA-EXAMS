import { NextRequest, NextResponse } from 'next/server';
import { getAuthSessionSecret, getStoredTeacherAccountsForBackup } from '@/lib/auth';
import { getRequestAuthSession, isSameOriginMutation } from '@/lib/auth-server';
import { getSchoolDb } from '@/lib/db';
import { createSafetySnapshot } from '@/lib/db/backup-archive';
import { computeStateHmac } from '@/lib/erp-security';
import { buildAcademicPromotionPlan } from '@/lib/roster-promotion';
import {
  hydrateServerStateIfCold,
  publishErpEvent,
  withServerStateLock,
  writeServerStateFile,
} from '@/lib/server-erp-store';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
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
  if (!isSameOriginMutation(req)) {
    return NextResponse.json(
      { ok: false, error: 'Cross-origin mutation rejected' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || !body.mappings || typeof body.mappings !== 'object') {
      return NextResponse.json(
        { ok: false, error: 'Promotion mappings object is required.' },
        { status: 400 }
      );
    }

    const rawMappings = body.mappings as Record<string, unknown>;
    const mappings: Record<string, string> = {};
    for (const [k, v] of Object.entries(rawMappings)) {
      if (typeof k === 'string' && typeof v === 'string' && k.trim() && v.trim()) {
        mappings[k.trim()] = v.trim();
      }
    }

    const normalizeRolls = body.normalizeRolls !== false;
    const resetAttendance = Boolean(body.resetAttendance);
    const dryRun = body.dryRun !== false;

    const outcome = await withServerStateLock(async () => {
      const existing = await hydrateServerStateIfCold();
      if (!existing || !existing.initialized) {
        return { missingState: true as const };
      }

      const plan = buildAcademicPromotionPlan({
        students: existing.students || [],
        classes: existing.classes || [],
        mappings,
        normalizeRolls,
        resetAttendance,
      });

      const preview = {
        promotedCount: plan.promotedCount,
        graduatedCount: plan.graduatedCount,
        keptCount: plan.keptCount,
        totalBefore: plan.totalBefore,
        totalAfter: plan.totalAfter,
        renumberedCount: plan.renumberedCount,
        sectionSummaries: plan.sectionSummaries,
      };

      if (dryRun) {
        return { missingState: false as const, dryRun: true as const, preview };
      }

      if (plan.promotedCount === 0 && plan.graduatedCount === 0) {
        return {
          missingState: false as const,
          dryRun: false as const,
          noChanges: true as const,
          preview,
        };
      }

      const db = getSchoolDb();
      const snapshot = await createSafetySnapshot({
        db,
        teachers: getStoredTeacherAccountsForBackup(),
        reason: 'Before Academic Year Promotion',
        actor: session.sub,
      });

      const nowMs = Date.now();
      const nextStateBase = {
        ...existing,
        students: plan.nextStudents,
        updatedAt: nowMs,
      };
      const stateToPersist = {
        ...nextStateBase,
        lastModifiedBy: session.sub,
        lastModifiedRole: session.role,
        integrityHmac: computeStateHmac(nextStateBase, getAuthSessionSecret()),
      };

      await writeServerStateFile(stateToPersist);

      db.appendAuditLog({
        actor: session.sub,
        role: session.role,
        action: 'roster.promote',
        entityType: 'roster',
        entityId: snapshot.id,
        summary: `Academic promotion executed: ${plan.promotedCount} promoted, ${plan.graduatedCount} graduated, ${plan.renumberedCount} rolls normalized (backup ${snapshot.id})`,
        createdAt: nowMs,
      });

      return {
        missingState: false as const,
        dryRun: false as const,
        noChanges: false as const,
        preview,
        snapshotId: snapshot.id,
        updatedAt: nowMs,
      };
    });

    if (outcome.missingState) {
      return NextResponse.json(
        { ok: false, error: 'Server state is not initialized yet.' },
        { status: 409 }
      );
    }

    if (outcome.dryRun) {
      return NextResponse.json({
        ok: true,
        dryRun: true,
        preview: outcome.preview,
      });
    }

    if (outcome.noChanges) {
      return NextResponse.json(
        {
          ok: false,
          error: 'No classes were mapped to promote or graduate.',
          preview: outcome.preview,
        },
        { status: 400 }
      );
    }

    publishErpEvent({
      type: 'erp_update',
      updatedAt: outcome.updatedAt,
      actor: session.sub,
    });

    return NextResponse.json({
      ok: true,
      dryRun: false,
      preview: outcome.preview,
      snapshotId: outcome.snapshotId,
      updatedAt: outcome.updatedAt,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to process promotion' },
      { status: 500 }
    );
  }
}
