import {
  ExamConfig,
  StudentCoScholasticGrades,
  StudentReportRow,
  SubjectBreakdown,
} from './report-card-types';

export type MarkDeltaItem =
  | {
      kind: 'subject_mark';
      studentId: string;
      examId: string;
      subject: string;
      value: number | 'AB' | null;
      breakdown?: SubjectBreakdown;
    }
  | {
      kind: 'internal_breakdown';
      studentId: string;
      examId: string;
      subject: string;
      breakdown: SubjectBreakdown;
      total: number | 'AB' | null;
    }
  | {
      kind: 'student_remark';
      studentId: string;
      examId?: string;
      subject?: string;
      remark: string;
    }
  | {
      kind: 'student_patch';
      studentId: string;
      examId?: string;
      patch: {
        rollNo?: string;
        name?: string;
        dob?: string;
        fatherName?: string;
        motherName?: string;
        house?: string;
        height?: string | number;
        weight?: string | number;
        attendance?: string;
        photoUrl?: string;
        coScholastic?: Partial<StudentCoScholasticGrades>;
      };
    }
  | {
      kind: 'student_upsert';
      student: StudentReportRow;
    }
  | {
      kind: 'student_delete';
      studentId: string;
    }
  | {
      kind: 'exam_config_upsert';
      examId: string;
      examConfig: ExamConfig;
    }
  | {
      kind: 'live_exam_change';
      liveExamId: string;
    }
  | {
      kind: 'live_coscholastic_exams_change';
      examIds: string[];
    };

/**
 * Computes exact SQLite row deltas (`subject_mark` / `student_remark`) by comparing a
 * previous student roster snapshot against the updated roster for `examId`.
 * Pure & browser-safe (no `node:*` imports).
 */
export function buildDiffMarkDeltasForStudents(params: {
  prevStudents: StudentReportRow[];
  nextStudents: StudentReportRow[];
  examId: string;
}): MarkDeltaItem[] {
  const { prevStudents, nextStudents, examId } = params;
  const prevById = new Map<string, StudentReportRow>();
  for (const stu of prevStudents) {
    prevById.set(stu.id, stu);
  }

  const deltas: MarkDeltaItem[] = [];
  for (const nextStu of nextStudents) {
    const prevStu = prevById.get(nextStu.id);
    if (!prevStu) continue;

    const subjectKeys = new Set<string>([
      ...Object.keys(prevStu.marks || {}),
      ...Object.keys(nextStu.marks || {}),
    ]);

    for (const sub of subjectKeys) {
      const oldVal = prevStu.marks?.[sub] ?? null;
      const newVal = nextStu.marks?.[sub] ?? null;
      const oldBd = prevStu.breakdowns?.[sub];
      const newBd = nextStu.breakdowns?.[sub];
      const bdChanged = JSON.stringify(oldBd || null) !== JSON.stringify(newBd || null);
      if (oldVal !== newVal || bdChanged) {
        deltas.push({
          kind: 'subject_mark',
          studentId: nextStu.id,
          examId,
          subject: sub,
          value: newVal,
          ...(newBd ? { breakdown: newBd } : {}),
        });
      }
    }

    if ((prevStu.customRemarks || '') !== (nextStu.customRemarks || '')) {
      deltas.push({
        kind: 'student_remark',
        studentId: nextStu.id,
        examId,
        remark: nextStu.customRemarks || '',
      });
    }

    const remarkSubjects = new Set<string>([
      ...Object.keys(prevStu.subjectRemarks || {}),
      ...Object.keys(nextStu.subjectRemarks || {}),
    ]);
    for (const sub of remarkSubjects) {
      const oldRem = prevStu.subjectRemarks?.[sub] || '';
      const newRem = nextStu.subjectRemarks?.[sub] || '';
      if (oldRem !== newRem) {
        deltas.push({
          kind: 'student_remark',
          studentId: nextStu.id,
          examId,
          subject: sub,
          remark: newRem,
        });
      }
    }
  }

  return deltas;
}
