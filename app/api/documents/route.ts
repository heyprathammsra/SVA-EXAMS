import { NextRequest, NextResponse } from 'next/server';
import { getRequestAuthSession, isSameOriginMutation } from '@/lib/auth-server';
import { getSchoolDb } from '@/lib/db';
import {
  sanitizeSchoolDocumentInput,
  type SchoolDocumentRecord,
} from '@/lib/school-documents';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const session = getRequestAuthSession(req);
  if (!session) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }
  try {
    const db = getSchoolDb();
    const documents = db.listSchoolDocuments();
    return NextResponse.json({ documents });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load saved documents' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const session = getRequestAuthSession(req);
  if (!session) {
    return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
  }
  if (session.role !== 'admin' && session.role !== 'teacher') {
    return NextResponse.json(
      { success: false, error: 'Insufficient permissions to save documents' },
      { status: 403 }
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
    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { success: false, error: 'Invalid document payload' },
        { status: 400 }
      );
    }

    const db = getSchoolDb();
    const now = Date.now();

    if (body.action === 'duplicate') {
      const sourceId = typeof body.documentId === 'string' ? body.documentId.trim() : '';
      if (!sourceId) {
        return NextResponse.json(
          { success: false, error: 'Missing documentId to duplicate' },
          { status: 400 }
        );
      }
      const existing = db.getSchoolDocumentById(sourceId);
      if (!existing) {
        return NextResponse.json(
          { success: false, error: 'Source document not found' },
          { status: 404 }
        );
      }
      const clone: SchoolDocumentRecord = {
        ...existing,
        id: `doc-${now}-${Math.random().toString(36).slice(2, 8)}`,
        title: `${existing.title} (Copy)`.slice(0, 140),
        createdBy: session.sub,
        updatedBy: session.sub,
        createdAt: now,
        updatedAt: now,
      };
      db.upsertSchoolDocument(clone);
      try {
        db.appendAuditLog({
          actor: session.sub,
          role: session.role,
          action: 'document.duplicate',
          entityType: 'school_document',
          entityId: clone.id,
          summary: `Duplicated school document "${existing.title}" as "${clone.title}"`,
          createdAt: now,
        });
      } catch {}
      return NextResponse.json({
        success: true,
        document: clone,
        documents: db.listSchoolDocuments(),
      });
    }

    const incoming = body.document !== undefined ? body.document : body;
    const requestedId =
      incoming && typeof incoming === 'object' && typeof (incoming as { id?: unknown }).id === 'string'
        ? (incoming as { id: string }).id.trim()
        : '';
    const existing = requestedId ? db.getSchoolDocumentById(requestedId) : null;

    if (existing && session.role !== 'admin' && existing.createdBy !== session.sub) {
      return NextResponse.json(
        { success: false, error: 'Only administrators or the document author can update this document' },
        { status: 403 }
      );
    }

    const sanitized = sanitizeSchoolDocumentInput(incoming, session.sub, existing);
    if (!sanitized) {
      return NextResponse.json(
        { success: false, error: 'Malformed document payload' },
        { status: 400 }
      );
    }

    db.upsertSchoolDocument(sanitized);
    try {
      db.appendAuditLog({
        actor: session.sub,
        role: session.role,
        action: existing ? 'document.update' : 'document.create',
        entityType: 'school_document',
        entityId: sanitized.id,
        summary: `${existing ? 'Updated' : 'Created'} school document "${sanitized.title}"`,
        createdAt: now,
      });
    } catch {}

    return NextResponse.json({
      success: true,
      document: sanitized,
      documents: db.listSchoolDocuments(),
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to save document' },
      { status: 500 }
    );
  }
}
