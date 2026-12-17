import { NextRequest, NextResponse } from 'next/server';
import {
  getAuthSessionSecret,
  getStoredTeacherAccountsForBackup,
  restoreTeacherAccountsFromBackup,
  StoredTeacherAccount,
} from '@/lib/auth';
import {
  getMaskedRequestSource,
  getRequestAuthSession,
  isSameOriginMutation,
} from '@/lib/auth-server';
import { getSchoolDb } from '@/lib/db';
import {
  buildPortableBackupZipBuffer,
  computeSnapshotDiffSummary,
  createSafetySnapshot,
  parseBackupUploadBuffer,
  restoreBackupMediaAssets,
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
    const db = getSchoolDb();
    const format = (req.nextUrl.searchParams.get('format') || 'zip').toLowerCase();
    const teachers = getStoredTeacherAccountsForBackup();

    if (format === 'json') {
      const state = db.readFullState();
      const mediaAssets = db.listMediaAssets();
      const now = new Date();
      const dateStamp = now.toISOString().slice(0, 10);

      const payload = {
        backupVersion: 1,
        exportedAt: now.toISOString(),
        exportedBy: auth.session.sub,
        provider: db.provider,
        state,
        teachers,
        mediaAssets,
      };

      try {
        db.appendAuditLog({
          actor: auth.session.sub,
          role: auth.session.role,
          action: 'backup.json',
          entityType: 'database',
          entityId: dateStamp,
          summary: `Exported JSON database backup (${state?.students?.length || 0} students, ${teachers.length} teachers)`,
          source: getMaskedRequestSource(req),
          createdAt: Date.now(),
        });
      } catch {}

      return new NextResponse(JSON.stringify(payload, null, 2), {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="school-erp-backup-${dateStamp}.json"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    const exported = await buildPortableBackupZipBuffer({
      db,
      teachers,
      actor: auth.session.sub,
    });

    try {
      db.appendAuditLog({
        actor: auth.session.sub,
        role: auth.session.role,
        action: 'backup.zip',
        entityType: 'database',
        entityId: exported.dateStamp,
        summary: `Exported full ZIP archive (${exported.payload.state?.students?.length || 0} students, ${exported.includedMediaCount} media files, ${teachers.length} teachers)`,
        source: getMaskedRequestSource(req),
        createdAt: Date.now(),
      });
    } catch {}

    return new NextResponse(new Uint8Array(exported.zipBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="school-erp-archive-${exported.dateStamp}.zip"`,
        'X-Included-Media-Count': String(exported.includedMediaCount),
        'X-Missing-Media-Count': String(exported.missingMediaCount),
        'Cache-Control': 'no-store',
      },
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to export database backup' },
      { status: 500 }
    );
  }
}

async function readIncomingUploadBuffer(req: NextRequest): Promise<{
  buffer: Buffer;
  fileName?: string;
} | null> {
  const contentType = (req.headers.get('content-type') || '').toLowerCase();

  if (contentType.includes('multipart/form-data')) {
    const formData = await req.formData();
    const entry = formData.get('file');
    if (!entry || typeof entry === 'string') return null;
    const arrayBuffer = await entry.arrayBuffer();
    return {
      buffer: Buffer.from(arrayBuffer),
      fileName: entry.name || 'backup.zip',
    };
  }

  const arrayBuffer = await req.arrayBuffer();
  if (!arrayBuffer || arrayBuffer.byteLength === 0) return null;
  return {
    buffer: Buffer.from(arrayBuffer),
    fileName: contentType.includes('zip') ? 'backup.zip' : 'backup.json',
  };
}

export async function POST(req: NextRequest) {
  const auth = requireAdmin(req);
  if (!auth.ok) return auth.response;
  if (!isSameOriginMutation(req)) {
    return NextResponse.json({ error: 'Cross-origin mutation rejected' }, { status: 403 });
  }

  try {
    const upload = await readIncomingUploadBuffer(req);
    if (!upload) {
      return NextResponse.json(
        { success: false, error: 'Missing backup file (.zip or .json).' },
        { status: 400 }
      );
    }

    const parsedImport = await parseBackupUploadBuffer(upload);
    const incomingState = parsedImport.payload.state as PersistedErpState;
    const incomingTeachers = Array.isArray(parsedImport.payload.teachers)
      ? (parsedImport.payload.teachers as StoredTeacherAccount[])
      : [];

    if (req.nextUrl.searchParams.get('preview') === '1') {
      const db = getSchoolDb();
      const diff = computeSnapshotDiffSummary({
        currentState: db.readFullState(),
        currentTeachersCount: getStoredTeacherAccountsForBackup().length,
        currentTemplatesCount: db.listTemplates().length,
        snapshot: {
          ...parsedImport.payload,
          id: 'upload_preview',
          reason: upload.fileName || 'Uploaded Backup',
          createdAt: Date.parse(parsedImport.payload.exportedAt) || Date.now(),
        },
      });
      return NextResponse.json({
        success: true,
        valid: true,
        sourceFormat: parsedImport.sourceFormat,
        exportedAt: parsedImport.payload.exportedAt,
        studentsCount: incomingState.students.length,
        examsCount: Object.keys(incomingState.examConfigs || {}).length,
        templatesCount: incomingState.reportCardTemplates?.length || 0,
        teachersCount: incomingTeachers.length,
        mediaFileCount: parsedImport.mediaFileCount,
        diff,
      });
    }

    const result = await withServerStateLock(async () => {
      const db = getSchoolDb();
      const nowMs = Date.now();

      let safetySnapshotId: string | null = null;
      try {
        const snap = await createSafetySnapshot({
          db,
          teachers: getStoredTeacherAccountsForBackup(),
          reason: 'Pre-Restore Auto Backup',
          actor: auth.session.sub,
          nowMs,
        });
        safetySnapshotId = snap.id;
      } catch {}

      const sanitizedState = sanitizeAndValidateErpState(
        incomingState,
        null,
        'admin',
        nowMs,
        null
      );

      const stateToPersist = {
        ...sanitizedState,
        lastModifiedBy: auth.session.sub,
        lastModifiedRole: 'admin' as const,
        integrityHmac: computeStateHmac(sanitizedState, getAuthSessionSecret()),
      };

      const maskedSource = getMaskedRequestSource(req);
      await writeServerStateFile(stateToPersist, {
        skipAuditTracking: true,
        actor: auth.session.sub,
        role: auth.session.role,
        source: maskedSource,
      });

      let restoredTeacherCount = getStoredTeacherAccountsForBackup().length;
      if (incomingTeachers.length > 0) {
        const restored = restoreTeacherAccountsFromBackup(incomingTeachers);
        restoredTeacherCount = restored.length;
      }

      const mediaResult = await restoreBackupMediaAssets({
        db,
        mediaAssetsMetadata: parsedImport.payload.mediaAssets || [],
        mediaBuffers: parsedImport.mediaBuffers,
        actor: auth.session.sub,
      });

      try {
        db.appendAuditLog({
          actor: auth.session.sub,
          role: auth.session.role,
          action: 'backup.restore',
          entityType: 'database',
          entityId: parsedImport.sourceFormat,
          summary: `Restored ${parsedImport.sourceFormat.toUpperCase()} backup (${sanitizedState.students.length} students, ${Object.keys(sanitizedState.examConfigs).length} exams, ${mediaResult.restoredCount} media files, ${restoredTeacherCount} teachers)`,
          source: maskedSource,
          createdAt: nowMs,
        });
      } catch {}

      return {
        updatedAt: sanitizedState.updatedAt,
        sourceFormat: parsedImport.sourceFormat,
        safetySnapshotId,
        studentsCount: sanitizedState.students.length,
        examsCount: Object.keys(sanitizedState.examConfigs).length,
        templatesCount: sanitizedState.reportCardTemplates?.length || 0,
        teachersCount: restoredTeacherCount,
        restoredMediaCount: mediaResult.restoredCount,
        skippedMediaCount: mediaResult.skippedCount,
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

    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Failed to restore database backup',
      },
      { status: 400 }
    );
  }
}
