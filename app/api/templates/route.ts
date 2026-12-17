import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getRequestAuthSession, isSameOriginMutation } from '@/lib/auth-server';
import { getSchoolDb } from '@/lib/db';
import {
  ExamTemplateAssignmentMap,
  ReportCardTemplateConfig,
  sanitizeReportCardTemplate,
} from '@/lib/report-card-template';
import {
  getServerStateVersion,
  invalidateServerStateCache,
  publishErpEvent,
} from '@/lib/server-erp-store';

export const dynamic = 'force-dynamic';

function buildTemplatesEtag(
  updatedAt: number,
  templates: ReportCardTemplateConfig[],
  assignments: ExamTemplateAssignmentMap
): string {
  const digest = createHash('sha256')
    .update(JSON.stringify({ updatedAt, templates, assignments }))
    .digest('hex')
    .slice(0, 16);
  return `W/"tpl-${updatedAt}-${digest}"`;
}

export async function GET(req: NextRequest) {
  const session = getRequestAuthSession(req);
  if (!session) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  try {
    const db = getSchoolDb();
    const version = getServerStateVersion();
    const templates = db.listTemplates();
    const examTemplateAssignments = db.getExamTemplateAssignments();
    const updatedAt = version.updatedAt || 0;
    const etag = buildTemplatesEtag(updatedAt, templates, examTemplateAssignments);

    const ifNoneMatch = req.headers.get('if-none-match')?.trim();
    if (ifNoneMatch === etag) {
      return new NextResponse(null, {
        status: 304,
        headers: {
          ETag: etag,
          'Cache-Control': 'no-cache, private',
        },
      });
    }

    return NextResponse.json(
      {
        exists: templates.length > 0 || Object.keys(examTemplateAssignments).length > 0,
        updatedAt,
        templates,
        reportCardTemplates: templates,
        examTemplateAssignments,
      },
      {
        status: 200,
        headers: {
          ETag: etag,
          'Cache-Control': 'no-cache, private',
        },
      }
    );
  } catch {
    return NextResponse.json(
      { error: 'Failed to load report card templates' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const session = getRequestAuthSession(req);
  if (!session) {
    return NextResponse.json(
      { success: false, error: 'Authentication required' },
      { status: 401 }
    );
  }
  if (session.role !== 'admin') {
    return NextResponse.json(
      { success: false, error: 'Administrator privileges required to modify templates' },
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
        { success: false, error: 'Invalid templates payload' },
        { status: 400 }
      );
    }

    const db = getSchoolDb();
    const rawTemplates = Array.isArray(body.templates)
      ? body.templates
      : Array.isArray(body.reportCardTemplates)
      ? body.reportCardTemplates
      : null;

    if (rawTemplates) {
      const cleaned = rawTemplates
        .slice(0, 25)
        .map((item: unknown) => sanitizeReportCardTemplate(item))
        .filter((item: ReportCardTemplateConfig | null): item is ReportCardTemplateConfig =>
          Boolean(item)
        );
      for (const tpl of cleaned) {
        db.upsertTemplate(tpl);
      }
    }

    if (
      body.examTemplateAssignments &&
      typeof body.examTemplateAssignments === 'object' &&
      !Array.isArray(body.examTemplateAssignments)
    ) {
      const existingAssignments = db.getExamTemplateAssignments();
      const incomingAssignments = body.examTemplateAssignments as Record<string, unknown>;
      for (const examId of Object.keys(existingAssignments)) {
        if (!(examId in incomingAssignments)) {
          db.setExamTemplateAssignment(examId, null);
        }
      }
      for (const [k, v] of Object.entries(incomingAssignments)) {
        const cleanExam = typeof k === 'string' ? k.trim().slice(0, 60) : '';
        if (!cleanExam) continue;
        if (typeof v === 'string' && v.trim()) {
          db.setExamTemplateAssignment(cleanExam, v.trim().slice(0, 80));
        } else {
          db.setExamTemplateAssignment(cleanExam, null);
        }
      }
    }

    const now = Date.now();
    invalidateServerStateCache();

    try {
      db.appendAuditLog({
        actor: session.sub,
        role: session.role,
        action: 'templates.save',
        entityType: 'word_template',
        entityId: 'all',
        summary: `Saved Word report card templates (${db.listTemplates().length} templates)`,
        createdAt: now,
      });
    } catch {}

    publishErpEvent({
      type: 'erp_update',
      updatedAt: now,
      actor: session.sub,
    });

    const templates = db.listTemplates();
    const examTemplateAssignments = db.getExamTemplateAssignments();
    return NextResponse.json({
      success: true,
      updatedAt: now,
      templates,
      reportCardTemplates: templates,
      examTemplateAssignments,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Failed to save templates',
      },
      { status: 500 }
    );
  }
}
