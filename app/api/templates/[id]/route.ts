import { NextRequest, NextResponse } from 'next/server';
import { getRequestAuthSession, isSameOriginMutation } from '@/lib/auth-server';
import { getSchoolDb } from '@/lib/db';
import { invalidateServerStateCache, publishErpEvent } from '@/lib/server-erp-store';

export const dynamic = 'force-dynamic';

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = getRequestAuthSession(req);
  if (!session) {
    return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
  }
  if (session.role !== 'admin') {
    return NextResponse.json(
      { success: false, error: 'Administrator privileges required to delete templates' },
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
    const cleanId = typeof id === 'string' ? id.trim() : '';
    if (!cleanId) {
      return NextResponse.json(
        { success: false, error: 'Template ID is required' },
        { status: 400 }
      );
    }

    const db = getSchoolDb();
    const deleted = db.deleteTemplate(cleanId);
    const now = Date.now();

    if (deleted) {
      invalidateServerStateCache();
      try {
        db.appendAuditLog({
          actor: session.sub,
          role: session.role,
          action: 'template.delete',
          entityType: 'word_template',
          entityId: cleanId,
          summary: `Deleted Word template "${cleanId}"`,
          createdAt: now,
        });
      } catch {}

      publishErpEvent({
        type: 'erp_update',
        updatedAt: now,
        actor: session.sub,
      });
    }

    return NextResponse.json({
      success: true,
      deleted,
      templates: db.listTemplates(),
      examTemplateAssignments: db.getExamTemplateAssignments(),
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to delete template' },
      { status: 500 }
    );
  }
}
