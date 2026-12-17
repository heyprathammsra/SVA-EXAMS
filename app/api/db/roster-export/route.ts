import { NextRequest, NextResponse } from 'next/server';
import { getMaskedRequestSource, getRequestAuthSession } from '@/lib/auth-server';
import { buildCsvDocument } from '@/lib/csv-safe';
import { getSchoolDb } from '@/lib/db';
import { computeExamAnalyticsReport } from '@/lib/db/exam-analytics';
import { getEffectiveExamConfigForClass } from '@/lib/report-card-types';

export const dynamic = 'force-dynamic';

function getAwardTier(percentage: number, failedCount: number): string {
  if (failedCount > 0) return 'Needs Improvement';
  if (percentage >= 90) return 'Distinction';
  if (percentage >= 75) return 'First Class with Merit';
  if (percentage >= 60) return 'First Class';
  if (percentage >= 33) return 'Pass';
  return 'Needs Improvement';
}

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
    const mode = (req.nextUrl.searchParams.get('mode') || 'roster').toLowerCase();
    const section = (req.nextUrl.searchParams.get('section') || '').trim() || null;
    const examId = (req.nextUrl.searchParams.get('examId') || '').trim() || null;
    const dateStamp = new Date().toISOString().slice(0, 10);

    const db = getSchoolDb();
    const state = db.readFullState();
    const students = Array.isArray(state?.students) ? state!.students : [];

    if (mode === 'merit') {
      const report = computeExamAnalyticsReport({
        state,
        examId,
        sectionFilter: section,
      });

      const safeExamSlug = (report.examId || 'exam').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 28);
      // Include all ranked students sorted by rank (using topPerformers isn't full list; recompute full merit order)
      const allRanked = [...report.topPerformers];
      // If full merit list requested across all students, derive from analytics report or compute cleanly:
      const examConfigs = state?.examConfigs || {};
      const baseExamConfig = report.examId ? examConfigs[report.examId] : undefined;
      const sectionLookup = new Map(
        (state?.classes || []).map((c) => [
          (c.section || '').trim().toLowerCase(),
          c.grade ? `${c.grade} · ${c.section}` : c.section,
        ])
      );

      const fullRows: Array<{
        rollNo: string;
        name: string;
        gradeLabel: string;
        totalObtained: number;
        totalMax: number;
        percentage: number;
        grade: string;
        failedCount: number;
      }> = [];

      if (state && baseExamConfig) {
        const filtered = students.filter((s) =>
          section && section.toLowerCase() !== 'all'
            ? (s.section || '').trim().toLowerCase() === section.toLowerCase()
            : true
        );
        for (const stu of filtered) {
          const eff = getEffectiveExamConfigForClass(baseExamConfig, stu.section || '', state.classes);
          let obtained = 0;
          let maxTotal = 0;
          let numericCount = 0;
          let failedCount = 0;
          for (const sub of eff?.subjects || []) {
            const subName = (sub?.name || '').trim();
            const subMax = typeof sub?.maxMarks === 'number' && sub.maxMarks > 0 ? sub.maxMarks : 100;
            if (!subName) continue;
            const examMarks = state.examMarksStore?.[report.examId]?.[stu.id];
            const raw =
              examMarks && subName in examMarks
                ? examMarks[subName]
                : state.selectedExam === report.examId
                  ? stu.marks?.[subName]
                  : null;
            if (raw === 'AB') {
              maxTotal += subMax;
            } else if (typeof raw === 'number' && Number.isFinite(raw)) {
              obtained += raw;
              maxTotal += subMax;
              numericCount += 1;
              if ((raw / subMax) * 100 < 33) failedCount += 1;
            }
          }
          if (numericCount > 0 && maxTotal > 0) {
            const pct = Math.round((obtained / maxTotal) * 1000) / 10;
            const matchedPerf = allRanked.find((e) => e.studentId === stu.id);
            fullRows.push({
              rollNo: stu.rollNo || '',
              name: stu.name || stu.id,
              gradeLabel:
                sectionLookup.get((stu.section || '').trim().toLowerCase()) || stu.section || '',
              totalObtained: Math.round(obtained * 10) / 10,
              totalMax: Math.round(maxTotal * 10) / 10,
              percentage: pct,
              grade:
                matchedPerf?.grade ||
                (pct >= 91
                  ? 'A1'
                  : pct >= 81
                    ? 'A2'
                    : pct >= 71
                      ? 'B1'
                      : pct >= 61
                        ? 'B2'
                        : pct >= 51
                          ? 'C1'
                          : pct >= 41
                            ? 'C2'
                            : pct >= 33
                              ? 'D'
                              : 'E'),
              failedCount,
            });
          }
        }
      }

      fullRows.sort((a, b) => b.percentage - a.percentage || b.totalObtained - a.totalObtained);

      let rank = 0;
      let prevPct: number | null = null;
      const csvBody = buildCsvDocument(
        [
          'Rank',
          'Roll No',
          'Student Name',
          'Class',
          'Exam',
          'Total Obtained',
          'Max Marks',
          'Percentage',
          'Grade',
          'Award Tier',
        ],
        fullRows.map((row, idx) => {
          if (prevPct === null || row.percentage !== prevPct) {
            rank = idx + 1;
            prevPct = row.percentage;
          }
          return [
            rank,
            row.rollNo,
            row.name,
            row.gradeLabel,
            report.examTitle,
            row.totalObtained,
            row.totalMax,
            `${row.percentage}%`,
            row.grade,
            getAwardTier(row.percentage, row.failedCount),
          ];
        })
      );

      try {
        db.appendAuditLog({
          actor: session.sub,
          role: session.role,
          action: 'roster.export',
          entityType: 'export',
          entityId: report.examId || 'merit',
          summary: `Exported Merit List CSV for ${report.examTitle || report.examId || 'exam'} (${fullRows.length} rows)`,
          source: getMaskedRequestSource(req),
          createdAt: Date.now(),
        });
      } catch {}

      return new NextResponse(csvBody, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="merit-list-${safeExamSlug}-${dateStamp}.csv"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    if (mode === 'absentee') {
      const analytics = computeExamAnalyticsReport({
        state,
        examId,
        sectionFilter: section,
      });
      const targetExamId = analytics.examId;
      const baseExamConfig = targetExamId ? state?.examConfigs?.[targetExamId] : undefined;
      const safeExamSlug = (targetExamId || 'exam').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 28);
      const sectionLookup = new Map(
        (state?.classes || []).map((c) => [
          (c.section || '').trim().toLowerCase(),
          c.grade ? `${c.grade} · ${c.section}` : c.section,
        ])
      );

      const rows: Array<Array<unknown>> = [];
      if (state && baseExamConfig) {
        const filtered = students.filter((s) =>
          section && section.toLowerCase() !== 'all'
            ? (s.section || '').trim().toLowerCase() === section.toLowerCase()
            : true
        );
        for (const stu of filtered) {
          const eff = getEffectiveExamConfigForClass(baseExamConfig, stu.section || '', state.classes);
          const absentSubs: string[] = [];
          const missingSubs: string[] = [];
          for (const sub of eff?.subjects || []) {
            const subName = (sub?.name || '').trim();
            if (!subName) continue;
            const examMarks = state.examMarksStore?.[targetExamId]?.[stu.id];
            const raw =
              examMarks && subName in examMarks
                ? examMarks[subName]
                : state.selectedExam === targetExamId
                  ? stu.marks?.[subName]
                  : null;
            if (raw === 'AB') {
              absentSubs.push(subName);
            } else if (typeof raw !== 'number' || !Number.isFinite(raw)) {
              missingSubs.push(subName);
            }
          }
          if (absentSubs.length > 0 || missingSubs.length > 0) {
            rows.push([
              stu.rollNo || '',
              stu.name || '',
              sectionLookup.get((stu.section || '').trim().toLowerCase()) || stu.section || '',
              analytics.examTitle,
              absentSubs.join(', ') || 'None',
              missingSubs.join(', ') || 'None',
              absentSubs.length + missingSubs.length,
            ]);
          }
        }
      }

      const csvBody = buildCsvDocument(
        [
          'Roll No',
          'Student Name',
          'Class',
          'Exam',
          'Absent Subjects (AB)',
          'Pending Entry Subjects',
          'Total Follow-Up Count',
        ],
        rows
      );

      try {
        db.appendAuditLog({
          actor: session.sub,
          role: session.role,
          action: 'roster.export',
          entityType: 'export',
          entityId: targetExamId || 'absentee',
          summary: `Exported Absentee Follow-Up CSV for ${analytics.examTitle || targetExamId || 'exam'} (${rows.length} rows)`,
          source: getMaskedRequestSource(req),
          createdAt: Date.now(),
        });
      } catch {}

      return new NextResponse(csvBody, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="absentee-followup-${safeExamSlug}-${dateStamp}.csv"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    // Default mode: Complete student roster CSV
    const filtered = students.filter((s) =>
      section && section.toLowerCase() !== 'all'
        ? (s.section || '').trim().toLowerCase() === section.toLowerCase()
        : true
    );
    const safeSecSlug = section
      ? section.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 24)
      : 'all-classes';

    const csvBody = buildCsvDocument(
      [
        'Roll No',
        'Class',
        'Section',
        'Student Name',
        'Admission No',
        'DOB',
        'Father Name',
        'Mother Name',
        'House',
        'Attendance',
        'Photo Uploaded',
      ],
      filtered.map((s) => [
        s.rollNo || '',
        s.class || '',
        s.section || '',
        s.name || '',
        s.admissionNo || '',
        s.dob || '',
        s.fatherName || '',
        s.motherName || '',
        s.house || '',
        s.attendance || '',
        s.photoUrl && s.photoUrl.trim() ? 'Yes' : 'No',
      ])
    );

    try {
      db.appendAuditLog({
        actor: session.sub,
        role: session.role,
        action: 'roster.export',
        entityType: 'export',
        entityId: section || 'all-classes',
        summary: `Exported Student Roster CSV (${section || 'All Classes'}, ${filtered.length} students)`,
        source: getMaskedRequestSource(req),
        createdAt: Date.now(),
      });
    } catch {}

    return new NextResponse(csvBody, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="student-roster-${safeSecSlug}-${dateStamp}.csv"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to export roster CSV' },
      { status: 500 }
    );
  }
}
