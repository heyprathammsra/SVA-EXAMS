import { NextRequest } from 'next/server';
import { getTeacherProfileByUsername } from '@/lib/auth';
import { getRequestAuthSession } from '@/lib/auth-server';
import { MarkDeltaItem } from '@/lib/marks-delta-shared';
import { ErpServerEvent, subscribeErpEvents } from '@/lib/server-erp-store';
import { isCoScholasticSpecialist } from '@/lib/teacher-permissions';

export const dynamic = 'force-dynamic';

type StudentPatchDelta = Extract<MarkDeltaItem, { kind: 'student_patch' }>;

export async function GET(req: NextRequest) {
  const session = getRequestAuthSession(req, { allowQueryToken: true });
  if (!session) {
    return new Response(JSON.stringify({ error: 'Authentication required' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const encoder = new TextEncoder();
  let unsubscribe: (() => void) | null = null;
  let keepaliveTimer: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream({
    start(controller) {
      const sendEvent = (payload: ErpServerEvent | { type: 'connected'; ts: number }) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        } catch {}
      };

      sendEvent({ type: 'connected', ts: Date.now() });

      unsubscribe = subscribeErpEvents(
        (event) => {
          if (session.role === 'teacher' && event.type === 'erp_update' && event.deltas) {
            const profile = getTeacherProfileByUsername(session.sub);
            if (isCoScholasticSpecialist(profile)) {
              const safeDeltas = event.deltas.filter(
                (d): d is StudentPatchDelta =>
                  d.kind === 'student_patch' &&
                  Boolean(d.patch) &&
                  typeof d.patch.coScholastic === 'object' &&
                  d.patch.coScholastic !== null
              );
              const { deltas: _omittedDeltas, ...restEvent } = event;
              void _omittedDeltas;
              sendEvent(
                safeDeltas.length > 0
                  ? {
                      ...restEvent,
                      deltas: safeDeltas.map((d) => ({
                        kind: 'student_patch' as const,
                        studentId: d.studentId,
                        ...(d.examId ? { examId: d.examId } : {}),
                        patch: { coScholastic: d.patch.coScholastic },
                      })),
                    }
                  : restEvent
              );
              return;
            }
          }
          sendEvent(event);
        },
        { username: session.sub, role: session.role }
      );

      keepaliveTimer = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`: ping\n\n`));
        } catch {}
      }, 20000);
    },
    cancel() {
      if (keepaliveTimer) {
        clearInterval(keepaliveTimer);
        keepaliveTimer = null;
      }
      if (unsubscribe) {
        unsubscribe();
        unsubscribe = null;
      }
    },
  });

  req.signal.addEventListener('abort', () => {
    if (keepaliveTimer) {
      clearInterval(keepaliveTimer);
      keepaliveTimer = null;
    }
    if (unsubscribe) {
      unsubscribe();
      unsubscribe = null;
    }
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
