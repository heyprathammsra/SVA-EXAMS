import { NextRequest, NextResponse } from 'next/server';
import { getRequestAuthSession, isSameOriginMutation } from '@/lib/auth-server';
import { getSchoolDb } from '@/lib/db';
import { sanitizeSchoolDocumentInput } from '@/lib/school-documents';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = getRequestAuthSession(req);
  if (!session) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }
  const { id } = await context.params;
  const db = getSchoolDb();
  const doc = db.getSchoolDocumentById(id);
  if (!doc) {
    return NextResponse.json({ error: 'Document not found' }, { status: 404 });
  }
  return NextResponse.json({ document: doc });
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = getRequestAuthSession(req);
  if (!session) {
    return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
  }
  if (session.role !== 'admin' && session.role !== 'teacher') {
    return NextResponse.json(
      { success: false, error: 'Insufficient permissions to edit documents' },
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
    const { id } = await context.params;
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'Invalid payload' }, { status: 400 });
    }

    const db = getSchoolDb();
    const existing = db.getSchoolDocumentById(id);
    if (existing && session.role !== 'admin' && existing.createdBy !== session.sub) {
      return NextResponse.json(
        { success: false, error: 'Only administrators or the document author can update this document' },
        { status: 403 }
      );
    }

    const incoming = body.document !== undefined ? body.document : body;
    const sanitized = sanitizeSchoolDocumentInput(
      { ...(incoming as Record<string, unknown>), id },
      session.sub,
      existing
    );
    if (!sanitized) {
      return NextResponse.json({ success: false, error: 'Malformed document payload' }, { status: 400 });
    }

    db.upsertSchoolDocument(sanitized);
    try {
      db.appendAuditLog({
        actor: session.sub,
        role: session.role,
        action: 'document.update',
        entityType: 'school_document',
        entityId: sanitized.id,
        summary: `Updated school document "${sanitized.title}"`,
        createdAt: Date.now(),
      });
    } catch {}

    return NextResponse.json({
      success: true,
      document: sanitized,
      documents: db.listSchoolDocuments(),
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to update document' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = getRequestAuthSession(req);
  if (!session) {
    return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
  }
  if (session.role !== 'admin' && session.role !== 'teacher') {
    return NextResponse.json(
      { success: false, error: 'Insufficient permissions to delete documents' },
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
    const { id } = await context.params;
    const db = getSchoolDb();
    const existing = db.getSchoolDocumentById(id);
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Document not found' }, { status: 404 });
    }
    if (session.role !== 'admin' && existing.createdBy !== session.sub) {
      return NextResponse.json(
        { success: false, error: 'Only administrators or the document author can delete this document' },
        { status: 403 }
      );
    }

    const deleted = db.deleteSchoolDocument(id);
    if (deleted) {
      try {
        db.appendAuditLog({
          actor: session.sub,
          role: session.role,
          action: 'document.delete',
          entityType: 'school_document',
          entityId: existing.id,
          summary: `Deleted school document "${existing.title}"`,
          createdAt: Date.now(),
        });
      } catch {}
    }

    return NextResponse.json({
      success: deleted,
      documents: db.listSchoolDocuments(),
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to delete document' },
      { status: 500 }
    );
  }
}
