import { NextRequest, NextResponse } from 'next/server';
import { getRequestAuthSession, isSameOriginMutation } from '@/lib/auth-server';
import { getSchoolDb } from '@/lib/db';
import {
  CustomRemarkPreset,
  isPresetDuplicate,
  RemarkPresetScope,
  sanitizePresetSubject,
  sanitizeRemarkPresetText,
} from '@/lib/remark-presets';
import { getTeacherProfileByUsername } from '@/lib/auth';
import { withServerStateLock } from '@/lib/server-erp-store';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const session = getRequestAuthSession(req);
  if (!session) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  try {
    const db = getSchoolDb();
    const presets = db.listRemarkPresets();
    return NextResponse.json(
      { ok: true, presets },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('GET /api/remark-presets error:', err);
    return NextResponse.json({ error: 'Could not load remark presets.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  if (!isSameOriginMutation(req)) {
    return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
  }
  const session = getRequestAuthSession(req);
  if (!session) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => null);
    const text = sanitizeRemarkPresetText(body?.text);
    if (!text) {
      return NextResponse.json(
        { error: 'Please enter a remark before saving a preset.' },
        { status: 400 }
      );
    }

    const requestedScope: RemarkPresetScope =
      body?.scope === 'class_teacher' ? 'class_teacher' : 'subject';

    // Only Admin can save Class Teacher presets unless teacher is a Class Teacher
    let effectiveScope: RemarkPresetScope = requestedScope;
    let displayName = 'Admin';
    if (session.role === 'teacher') {
      const profile = getTeacherProfileByUsername(session.sub);
      displayName = profile?.name || session.sub;
      const isClassTeacher = Boolean(
        profile && Array.isArray(profile.classTeacherOf) && profile.classTeacherOf.length > 0
      );
      if (requestedScope === 'class_teacher' && !isClassTeacher) {
        effectiveScope = 'subject';
      }
    }

    const subject = effectiveScope === 'subject' ? sanitizePresetSubject(body?.subject) : null;

    const result = await withServerStateLock(async () => {
      const db = getSchoolDb();
      const existing = db.listRemarkPresets();
      const duplicate = isPresetDuplicate(existing, {
        text,
        scope: effectiveScope,
        subject,
      });

      const preset: CustomRemarkPreset = {
        id: `rp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        text,
        scope: effectiveScope,
        subject,
        createdBy: session.sub,
        createdByName: displayName,
        createdAt: Date.now(),
      };

      const presets = duplicate ? existing : db.saveRemarkPreset(preset);
      return { preset, presets, duplicate };
    });

    return NextResponse.json({
      ok: true,
      duplicate: result.duplicate,
      preset: result.preset,
      presets: result.presets,
    });
  } catch (err) {
    console.error('POST /api/remark-presets error:', err);
    return NextResponse.json({ error: 'Could not save remark preset.' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  if (!isSameOriginMutation(req)) {
    return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
  }
  const session = getRequestAuthSession(req);
  if (!session) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  const presetId = (req.nextUrl.searchParams.get('id') || '').trim();
  if (!presetId) {
    return NextResponse.json({ error: 'Preset ID is required.' }, { status: 400 });
  }

  try {
    const outcome = await withServerStateLock(async () => {
      const db = getSchoolDb();
      const existing = db.listRemarkPresets();
      const target = existing.find((p) => p.id === presetId);
      if (!target) {
        return { status: 404 as const, presets: existing };
      }
      if (session.role !== 'admin' && target.createdBy !== session.sub) {
        return { status: 403 as const, presets: existing };
      }
      const { presets } = db.deleteRemarkPreset(presetId);
      return { status: 200 as const, presets };
    });

    if (outcome.status === 404) {
      return NextResponse.json({ error: 'Preset not found.' }, { status: 404 });
    }
    if (outcome.status === 403) {
      return NextResponse.json(
        { error: 'You can only delete presets that you created.' },
        { status: 403 }
      );
    }

    return NextResponse.json({ ok: true, presets: outcome.presets });
  } catch (err) {
    console.error('DELETE /api/remark-presets error:', err);
    return NextResponse.json({ error: 'Could not delete remark preset.' }, { status: 500 });
  }
}
