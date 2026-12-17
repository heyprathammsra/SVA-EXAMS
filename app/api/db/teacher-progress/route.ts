import { NextRequest, NextResponse } from 'next/server';
import { getRequestAuthSession } from '@/lib/auth-server';
import { buildCsvDocument } from '@/lib/csv-safe';
import { getSchoolDb } from '@/lib/db';
import { computeTeacherProgressReport } from '@/lib/db/teacher-progress';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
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

  try {
    const examId = (req.nextUrl.searchParams.get('examId') || '').trim() || null;
    const format = (req.nextUrl.searchParams.get('format') || 'json').toLowerCase();

    const db = getSchoolDb();
    const state = db.readFullState();
    const rawTeachers = db.listTeacherAccounts();

    // Strip passwordHashHex before passing into progress report
    const safeTeachers = rawTeachers.map((t) => ({
      id: t.id,
      name: t.name,
      username: t.username,
      teacherType: t.teacherType,
      allowedCoScholasticKeys: t.allowedCoScholasticKeys,
      assignedSubject: t.assignedSubject,
      assignedClasses: t.assignedClasses,
      classTeacherOf: t.classTeacherOf,
      assignments: t.assignments,
    }));

    const report = computeTeacherProgressReport({
      state,
      teachers: safeTeachers,
      examId,
    });

    if (format === 'csv') {
      const dateStamp = new Date().toISOString().slice(0, 10);
      const safeSlug = (report.examId || 'exam').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 28);
      const csvBody = buildCsvDocument(
        [
          'Exam',
          'Teacher Name',
          'Username',
          'Primary Subject',
          'Class Teacher Of',
          'Assigned Classes/Subjects',
          'Marks Entered',
          'Total Expected',
          'Completion %',
          'Pending Class Remarks',
          'Pending Items',
        ],
        report.teachers.map((t) => [
          report.examTitle,
          t.name,
          t.username,
          t.primarySubject,
          t.classTeacherOf || 'None',
          t.assignedPairsCount,
          t.filledMarkCells,
          t.totalMarkCells,
          `${t.completionPercent}%`,
          t.pendingRemarksCount,
          t.pendingPairs
            .map((p) => `${p.gradeLabel} · ${p.subject} (${p.filledCells}/${p.totalCells})`)
            .join('; ') || 'All Submitted',
        ])
      );
      return new NextResponse(csvBody, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="teacher-submissions-${safeSlug}-${dateStamp}.csv"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    return NextResponse.json(
      { ok: true, report },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err: unknown) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to compute teacher progress report',
      },
      { status: 500 }
    );
  }
}
