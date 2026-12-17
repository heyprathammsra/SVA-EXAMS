import { NextRequest, NextResponse } from 'next/server';
import { getTeacherProfileByUsername } from '@/lib/auth';
import { getRequestAuthSession } from '@/lib/auth-server';
import { buildCsvDocument } from '@/lib/csv-safe';
import { getSchoolDb } from '@/lib/db';
import { buildStudentAcademicDossier } from '@/lib/db/student-dossier';
import {
  getVisibleSectionsForUser,
  isCoScholasticSpecialist,
} from '@/lib/teacher-permissions';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const session = getRequestAuthSession(req);
  if (!session) {
    return NextResponse.json({ ok: false, error: 'Authentication required' }, { status: 401 });
  }

  try {
    const studentId = (req.nextUrl.searchParams.get('studentId') || '').trim();
    const format = (req.nextUrl.searchParams.get('format') || 'json').toLowerCase();
    if (!studentId) {
      return NextResponse.json({ ok: false, error: 'studentId is required' }, { status: 400 });
    }

    const db = getSchoolDb();
    const state = db.readFullState();
    const dossier = buildStudentAcademicDossier({ state, studentId });
    if (!dossier) {
      return NextResponse.json({ ok: false, error: 'Student not found' }, { status: 404 });
    }

    if (session.role === 'teacher') {
      const teacherProfile = getTeacherProfileByUsername(session.sub);
      if (isCoScholasticSpecialist(teacherProfile)) {
        return NextResponse.json(
          { ok: false, error: 'Page 3 specialist accounts cannot access academic dossiers.' },
          { status: 403 }
        );
      }
      const allSections = (state?.classes || []).map((c) => c.section).filter(Boolean);
      const visible = getVisibleSectionsForUser(allSections, 'teacher', teacherProfile);
      const canSee = visible.some(
        (sec) => sec.toLowerCase() === (dossier.student.section || '').toLowerCase()
      );
      if (!canSee) {
        return NextResponse.json(
          { ok: false, error: 'You are not authorized to view this student dossier.' },
          { status: 403 }
        );
      }
    }

    if (format === 'csv') {
      const dateStamp = new Date().toISOString().slice(0, 10);
      const safeName = (dossier.student.name || dossier.student.id)
        .replace(/[^a-zA-Z0-9_-]+/g, '_')
        .slice(0, 32);

      const rows: Array<Array<unknown>> = [];
      for (const exam of dossier.exams) {
        for (const sub of exam.subjects) {
          rows.push([
            dossier.student.rollNo,
            dossier.student.name,
            dossier.student.gradeLabel,
            exam.examTitle,
            sub.subject,
            sub.mark ?? '',
            sub.maxMarks,
            sub.percent !== null ? `${sub.percent}%` : '',
            exam.percentage !== null ? `${exam.percentage}%` : '',
            exam.grade,
            exam.classRank ?? '',
            exam.classTeacherRemark,
          ]);
        }
      }

      const csvBody = buildCsvDocument(
        [
          'Roll No',
          'Student Name',
          'Class',
          'Exam',
          'Subject',
          'Marks Obtained',
          'Max Marks',
          'Subject %',
          'Exam Total %',
          'Exam Grade',
          'Class Rank',
          'Class Teacher Remark',
        ],
        rows
      );

      return new NextResponse(csvBody, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="transcript-${safeName}-${dateStamp}.csv"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    return NextResponse.json(
      { ok: true, dossier },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err: unknown) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to build student transcript',
      },
      { status: 500 }
    );
  }
}
