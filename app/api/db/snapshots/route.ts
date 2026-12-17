import { NextRequest, NextResponse } from 'next/server';
import {
  getAuthSessionSecret,
  getStoredTeacherAccountsForBackup,
  restoreTeacherAccountsFromBackup,
} from '@/lib/auth';
import { getRequestAuthSession, isSameOriginMutation } from '@/lib/auth-server';
import { getSchoolDb } from '@/lib/db';
import {
  computeSnapshotDiffSummary,
  createSafetySnapshot,
  deleteSafetySnapshot,
  listSafetySnapshots,
  readSafetySnapshotPayload,
} from '@/lib/db/backup-archive';
import { PersistedErpState } from '@/lib/erp-persistence';
import { computeStateHmac, sanitizeAndValidateErpState } from '@/lib/erp-security';
import {
  publishErpEvent,
  withServerStateLock,
  writeServerStateFile,
} from '@/lib/server-erp-store';

export const dynamic = 'force-dynamic';

function requireAdmin(req: NextRequest) {
  const session = getRequestAuthSession(req);
  if (!session) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: 'Authentication required' }, { status: 401 }),
    };
  }
  if (session.role !== 'admin') {
    return {
      ok: false as const,
      response: NextResponse.json(
        { error: 'Administrator privileges required' },
        { status: 403 }
      ),
    };
  }
  return { ok: true as const, session };
}

export async function GET(req: NextRequest) {
  const auth = requireAdmin(req);
  if (!auth.ok) return auth.response;

  try {
    const snapshotId = (req.nextUrl.searchParams.get('id') || '').trim();
    const isDownload = req.nextUrl.searchParams.get('download') === '1';
    const isCompare = req.nextUrl.searchParams.get('compare') === '1';

    if (snapshotId && isCompare) {
      const loaded = await readSafetySnapshotPayload(snapshotId);
      if (!loaded || !loaded.state) {
        return NextResponse.json(
          { ok: false, error: 'Selected safety snapshot could not be found.' },
          { status: 404 }
        );
      }
      const db = getSchoolDb();
      const diff = computeSnapshotDiffSummary({
        currentState: db.readFullState(),
        currentTeachersCount: getStoredTeacherAccountsForBackup().length,
        currentTemplatesCount: db.listTemplates().length,
        snapshot: loaded,
      });
      return NextResponse.json({ ok: true, diff });
    }

    if (snapshotId && isDownload) {
      const loaded = await readSafetySnapshotPayload(snapshotId);
      if (!loaded || !loaded.state) {
        return NextResponse.json(
          { ok: false, error: 'Selected safety snapshot could not be found.' },
          { status: 404 }
        );
      }

      const backupDoc = {
        backupVersion: 2,
        exportedAt: new Date(loaded.createdAt || Date.now()).toISOString(),
        exportedBy: loaded.exportedBy || auth.session.sub,
        snapshotId: loaded.id,
        snapshotReason: loaded.reason,
        provider: 'sqlite-wal',
        state: loaded.state,
        teachers: loaded.teachers || [],
        mediaAssets: Array.isArray(loaded.mediaAssets) ? loaded.mediaAssets : [],
      };

      return new NextResponse(JSON.stringify(backupDoc, null, 2), {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="checkpoint-${snapshotId}.json"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    const snapshots = await listSafetySnapshots();
    return NextResponse.json({
      ok: true,
      snapshots,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to list safety snapshots' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = requireAdmin(req);
  if (!auth.ok) return auth.response;
  if (!isSameOriginMutation(req)) {
    return NextResponse.json({ success: false, error: 'Cross-origin mutation rejected' }, { status: 403 });
  }

  try {
    const body = (await req.json().catch(() => ({}))) as {
      action?: string;
      reason?: string;
      snapshotId?: string;
    };

    if (body.action === 'restore') {
      const snapshotId = (body.snapshotId || '').trim();
      const loaded = await readSafetySnapshotPayload(snapshotId);
      if (!loaded || !loaded.state) {
        return NextResponse.json(
          { success: false, error: 'Selected safety snapshot could not be found or is invalid.' },
          { status: 404 }
        );
      }

      const result = await withServerStateLock(async () => {
        const db = getSchoolDb();
        const nowMs = Date.now();

        let safetySnapshotId: string | null = null;
        try {
          const autoSnap = await createSafetySnapshot({
            db,
            teachers: getStoredTeacherAccountsForBackup(),
            reason: 'Pre-Rollback Auto',
            actor: auth.session.sub,
            nowMs,
          });
          safetySnapshotId = autoSnap.id;
        } catch {}

        const sanitizedState = sanitizeAndValidateErpState(
          loaded.state as PersistedErpState,
          null,
          'admin',
          nowMs + 1,
          null
        );

        await writeServerStateFile({
          ...sanitizedState,
          lastModifiedBy: auth.session.sub,
          lastModifiedRole: 'admin' as const,
          integrityHmac: computeStateHmac(sanitizedState, getAuthSessionSecret()),
        });

        let teachersCount = getStoredTeacherAccountsForBackup().length;
        if (Array.isArray(loaded.teachers) && loaded.teachers.length > 0) {
          teachersCount = restoreTeacherAccountsFromBackup(loaded.teachers).length;
        }

        db.appendAuditLog({
          actor: auth.session.sub,
          role: auth.session.role,
          action: 'db.snapshot_restore',
          entityType: 'database',
          entityId: snapshotId,
          summary: `Rolled back database to checkpoint "${loaded.reason}" (${sanitizedState.students.length} students)`,
          createdAt: nowMs + 1,
        });

        return {
          updatedAt: sanitizedState.updatedAt,
          studentsCount: sanitizedState.students.length,
          examsCount: Object.keys(sanitizedState.examConfigs).length,
          teachersCount,
          safetySnapshotId,
        };
      });

      publishErpEvent({
        type: 'erp_update',
        updatedAt: result.updatedAt,
        actor: auth.session.sub,
      });
      publishErpEvent({
        type: 'users_update',
        updatedAt: result.updatedAt,
      });

      return NextResponse.json({ success: true, ...result });
    }

    const rawReason = typeof body.reason === 'string' ? body.reason : '';
    const cleanedReason = rawReason
      .replace(/[\u0000-\u001f\u007f]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80);
    const reason = cleanedReason || 'Manual Checkpoint';
    const snapshot = await withServerStateLock(async () => {
      const db = getSchoolDb();
      const created = await createSafetySnapshot({
        db,
        teachers: getStoredTeacherAccountsForBackup(),
        reason,
        actor: auth.session.sub,
      });

      db.appendAuditLog({
        actor: auth.session.sub,
        role: auth.session.role,
        action: 'db.snapshot_create',
        entityType: 'database',
        entityId: created.id,
        summary: `Saved server checkpoint "${created.reason}" (${created.studentsCount} students)`,
        createdAt: created.createdAt,
      });
      return created;
    });

    return NextResponse.json({
      success: true,
      snapshot,
      snapshots: await listSafetySnapshots(),
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Snapshot operation failed' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const auth = requireAdmin(req);
  if (!auth.ok) return auth.response;
  if (!isSameOriginMutation(req)) {
    return NextResponse.json({ success: false, error: 'Cross-origin mutation rejected' }, { status: 403 });
  }

  const snapshotId = (req.nextUrl.searchParams.get('id') || '').trim();
  const removed = await deleteSafetySnapshot(snapshotId);
  if (!removed) {
    return NextResponse.json(
      { success: false, error: 'Snapshot not found or invalid ID.' },
      { status: 404 }
    );
  }
  return NextResponse.json({ success: true, snapshots: await listSafetySnapshots() });
}
