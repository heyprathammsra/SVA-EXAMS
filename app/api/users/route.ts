import { NextRequest, NextResponse } from 'next/server';
import {
  deleteTeacherUser,
  getStoredTeacherAccountsForBackup,
  listTeacherUsers,
  restoreTeacherAccountsFromBackup,
  syncTeacherMappingsOnClassDelete,
  syncTeacherMappingsOnClassRename,
  syncTeacherMappingsOnSubjectRename,
  upsertTeacherUser,
} from '@/lib/auth';
import { getRequestAuthSession, isSameOriginMutation } from '@/lib/auth-server';
import { buildCsvDocument } from '@/lib/csv-safe';
import { getSchoolDb } from '@/lib/db';
import { publishErpEvent } from '@/lib/server-erp-store';

export const dynamic = 'force-dynamic';

function notifyTeacherRosterChanged(actor: string, action: string, summary: string): void {
  const now = Date.now();
  try {
    getSchoolDb().appendAuditLog({
      actor,
      role: 'admin',
      action,
      entityType: 'teacher_user',
      entityId: 'roster',
      summary,
      createdAt: now,
    });
  } catch {
    // Audit log is non-blocking
  }
  publishErpEvent({ type: 'users_update', updatedAt: now });
}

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

  if (req.nextUrl.searchParams.get('export') === '1') {
    const accounts = getStoredTeacherAccountsForBackup();
    const dateStamp = new Date().toISOString().slice(0, 10);
    const payload = {
      backupType: 'teacher_roster',
      version: 1,
      exportedAt: new Date().toISOString(),
      exportedBy: auth.session.sub,
      teachers: accounts,
    };
    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="school-teacher-accounts-${dateStamp}.json"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  if ((req.nextUrl.searchParams.get('format') || '').toLowerCase() === 'csv') {
    const teachers = listTeacherUsers();
    const dateStamp = new Date().toISOString().slice(0, 10);
    const csvBody = buildCsvDocument(
      [
        'Name',
        'Username',
        'Account Type',
        'Primary Subject',
        'Class Teacher Of',
        'Assigned Classes',
        'Page 3 Items',
      ],
      teachers.map((t) => [
        t.name,
        t.username,
        t.teacherType === 'co_scholastic' ? 'Page 3 Specialist' : 'Academic Teacher',
        t.assignedSubject,
        t.teacherType === 'co_scholastic' ? 'All Classes (Page 3)' : t.classTeacherOf || 'None',
        t.teacherType === 'co_scholastic'
          ? 'All Classes (Page 3 Only)'
          : (t.assignedClasses || []).join('; '),
        t.teacherType === 'co_scholastic' ? (t.allowedCoScholasticKeys || []).join('; ') : '',
      ])
    );
    return new NextResponse(csvBody, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="school-teacher-directory-${dateStamp}.csv"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  const teachers = listTeacherUsers();
  return NextResponse.json({
    teachers,
  });
}

export async function POST(req: NextRequest) {
  const auth = requireAdmin(req);
  if (!auth.ok) return auth.response;
  if (!isSameOriginMutation(req)) {
    return NextResponse.json({ error: 'Cross-origin mutation rejected' }, { status: 403 });
  }

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request payload' }, { status: 400 });
    }

    const res = upsertTeacherUser({
      id: typeof body.id === 'string' ? body.id : undefined,
      name: typeof body.name === 'string' ? body.name : '',
      username: typeof body.username === 'string' ? body.username : '',
      password: typeof body.password === 'string' ? body.password : undefined,
      teacherType: body.teacherType === 'co_scholastic' ? 'co_scholastic' : 'academic',
      allowedCoScholasticKeys: Array.isArray(body.allowedCoScholasticKeys)
        ? body.allowedCoScholasticKeys
        : undefined,
      assignedSubject: typeof body.assignedSubject === 'string' ? body.assignedSubject : '',
      assignedClasses: Array.isArray(body.assignedClasses) ? body.assignedClasses : [],
      classTeacherOf:
        body.classTeacherOf === null || typeof body.classTeacherOf === 'string'
          ? body.classTeacherOf
          : null,
      assignments: Array.isArray(body.assignments) ? body.assignments : undefined,
    });

    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: 400 });
    }

    notifyTeacherRosterChanged(
      auth.session.sub,
      'teacher.upsert',
      `Saved teacher account "${res.teacher.username}" (${res.teacher.name})`
    );

    return NextResponse.json({
      success: true,
      teacher: res.teacher,
      teachers: res.teachers,
    });
  } catch {
    return NextResponse.json({ error: 'Failed to save teacher user' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  return POST(req);
}

export async function DELETE(req: NextRequest) {
  const auth = requireAdmin(req);
  if (!auth.ok) return auth.response;
  if (!isSameOriginMutation(req)) {
    return NextResponse.json({ error: 'Cross-origin mutation rejected' }, { status: 403 });
  }

  try {
    const url = new URL(req.url);
    const queryUsername = url.searchParams.get('username') || url.searchParams.get('id') || '';
    const body = await req.json().catch(() => null);
    const target = queryUsername || body?.username || body?.id || '';

    const res = deleteTeacherUser(String(target));
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: 400 });
    }

    notifyTeacherRosterChanged(
      auth.session.sub,
      'teacher.delete',
      `Removed teacher account "${String(target)}"`
    );

    return NextResponse.json({
      success: true,
      teachers: res.teachers,
    });
  } catch {
    return NextResponse.json({ error: 'Failed to delete teacher user' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const auth = requireAdmin(req);
  if (!auth.ok) return auth.response;
  if (!isSameOriginMutation(req)) {
    return NextResponse.json({ error: 'Cross-origin mutation rejected' }, { status: 403 });
  }

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid sync payload' }, { status: 400 });
    }

    if (body.action === 'renameClass') {
      const oldSection = typeof body.oldSection === 'string' ? body.oldSection : '';
      const newSection = typeof body.newSection === 'string' ? body.newSection : '';
      const teachers = syncTeacherMappingsOnClassRename(oldSection, newSection);
      notifyTeacherRosterChanged(
        auth.session.sub,
        'teacher.rename_class',
        `Updated teacher class assignments: ${oldSection} -> ${newSection}`
      );
      return NextResponse.json({ success: true, teachers });
    }

    if (body.action === 'deleteClass') {
      const section = typeof body.section === 'string' ? body.section : '';
      const teachers = syncTeacherMappingsOnClassDelete(section);
      notifyTeacherRosterChanged(
        auth.session.sub,
        'teacher.delete_class',
        `Removed class "${section}" from teacher assignments`
      );
      return NextResponse.json({ success: true, teachers });
    }

    if (body.action === 'renameSubject') {
      const oldSubject = typeof body.oldSubject === 'string' ? body.oldSubject : '';
      const newSubject = typeof body.newSubject === 'string' ? body.newSubject : '';
      const teachers = syncTeacherMappingsOnSubjectRename(oldSubject, newSubject);
      notifyTeacherRosterChanged(
        auth.session.sub,
        'teacher.rename_subject',
        `Updated teacher subject assignments: ${oldSubject} -> ${newSubject}`
      );
      return NextResponse.json({ success: true, teachers });
    }

    if (body.action === 'restoreTeachers') {
      const rawList = Array.isArray(body.teachers) ? body.teachers : [];
      if (rawList.length === 0) {
        return NextResponse.json(
          { error: 'Teacher backup file contains no valid teacher accounts' },
          { status: 400 }
        );
      }
      const teachers = restoreTeacherAccountsFromBackup(rawList);
      notifyTeacherRosterChanged(
        auth.session.sub,
        'teacher.upsert',
        `Restored ${teachers.length} teacher account(s) from backup`
      );
      return NextResponse.json({
        success: true,
        restoredCount: teachers.length,
        teachers,
      });
    }

    return NextResponse.json({ error: 'Unsupported sync action' }, { status: 400 });
  } catch {
    return NextResponse.json({ error: 'Failed to sync teacher mappings' }, { status: 500 });
  }
}
