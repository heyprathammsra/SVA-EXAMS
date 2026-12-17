import { NextRequest, NextResponse } from 'next/server';
import { getTeacherProfileByUsername } from '@/lib/auth';
import { getRequestAuthSession } from '@/lib/auth-server';
import { getSchoolDb } from '@/lib/db';
import { getVisibleSectionsForUser } from '@/lib/teacher-permissions';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const session = getRequestAuthSession(req);
  if (!session) {
    return NextResponse.json({ ok: false, error: 'Authentication required' }, { status: 401 });
  }

  try {
    const rawQuery = (req.nextUrl.searchParams.get('q') || '').trim().toLowerCase();
    const rawLimit = Number(req.nextUrl.searchParams.get('limit'));
    const limit = Math.max(1, Math.min(50, Number.isFinite(rawLimit) && rawLimit > 0 ? Math.floor(rawLimit) : 25));

    const db = getSchoolDb();
    const state = db.readFullState();
    const students = Array.isArray(state?.students) ? state!.students : [];
    const classes = Array.isArray(state?.classes) ? state!.classes : [];

    const gradeLabelBySection = new Map<string, string>();
    for (const c of classes) {
      const sec = (c.section || '').trim();
      if (!sec) continue;
      gradeLabelBySection.set(sec.toLowerCase(), c.grade ? `${c.grade} · ${sec}` : sec);
    }

    let allowedSet: Set<string> | null = null;
    if (session.role === 'teacher') {
      const teacherProfile = getTeacherProfileByUsername(session.sub);
      const allSections = classes.map((c) => c.section).filter(Boolean);
      const visible = getVisibleSectionsForUser(allSections, 'teacher', teacherProfile);
      allowedSet = new Set(visible.map((s) => s.toLowerCase()));
    }

    const matches = [];
    for (const stu of students) {
      const secKey = (stu.section || '').trim().toLowerCase();
      if (allowedSet && !allowedSet.has(secKey)) continue;

      if (rawQuery) {
        const haystack = [
          stu.name,
          stu.rollNo,
          stu.admissionNo,
          stu.section,
          stu.class,
          stu.fatherName,
          stu.motherName,
          stu.house,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();

        if (!haystack.includes(rawQuery)) continue;
      }

      matches.push({
        studentId: stu.id,
        rollNo: stu.rollNo || '',
        name: stu.name || '',
        admissionNo: stu.admissionNo || '',
        section: stu.section || '',
        gradeLabel:
          gradeLabelBySection.get(secKey) ||
          (stu.class ? `Class ${stu.class} · ${stu.section}` : stu.section || ''),
        fatherName: stu.fatherName || '',
        house: stu.house || '',
        hasPhoto: Boolean(stu.photoUrl && stu.photoUrl.trim()),
      });

      if (matches.length >= limit) break;
    }

    return NextResponse.json(
      { ok: true, query: rawQuery, totalMatched: matches.length, results: matches },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err: unknown) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Student search failed' },
      { status: 500 }
    );
  }
}
