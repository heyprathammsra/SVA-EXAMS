'use client';

import type {
  ExamBreakdownsStore,
  ExamMarksStore,
  ExamRemarksStore,
} from '@/lib/erp-persistence';
import type { MarkDeltaItem } from '@/lib/marks-delta-shared';
import type { StudentReportRow, SubjectBreakdown } from '@/lib/report-card-types';

export interface IncrementalDeltaApplyInput {
  deltas: MarkDeltaItem[];
  selectedExam: string;
  students: StudentReportRow[];
  examMarksStore: ExamMarksStore;
  examBreakdownsStore: ExamBreakdownsStore;
  examRemarksStore: ExamRemarksStore;
}

export interface IncrementalDeltaApplyResult {
  applied: boolean;
  requiresFullSync: boolean;
  students: StudentReportRow[];
  examMarksStore: ExamMarksStore;
  examBreakdownsStore: ExamBreakdownsStore;
  examRemarksStore: ExamRemarksStore;
}

type LightweightMarkDelta = Extract<
  MarkDeltaItem,
  { kind: 'subject_mark' | 'internal_breakdown' | 'student_remark' | 'student_patch' }
>;

function isLightweightMarkDelta(d: MarkDeltaItem): d is LightweightMarkDelta {
  return Boolean(
    d &&
      (d.kind === 'subject_mark' ||
        d.kind === 'internal_breakdown' ||
        d.kind === 'student_remark' ||
        d.kind === 'student_patch')
  );
}

/**
 * Applies lightweight incoming SSE deltas (`subject_mark`, `internal_breakdown`,
 * `student_remark`, `student_patch`) directly to in-memory client stores without
 * triggering a full `/api/erp-state` network reload.
 *
 * Returns `requiresFullSync: true` for structural mutations (`student_upsert`,
 * `student_delete`, `exam_config_upsert`, `live_exam_change`) or unknown students.
 */
export function applyIncomingSseDeltas(
  input: IncrementalDeltaApplyInput
): IncrementalDeltaApplyResult {
  const { deltas, selectedExam } = input;
  if (!Array.isArray(deltas) || deltas.length === 0) {
    return {
      applied: false,
      requiresFullSync: true,
      students: input.students,
      examMarksStore: input.examMarksStore,
      examBreakdownsStore: input.examBreakdownsStore,
      examRemarksStore: input.examRemarksStore,
    };
  }

  // Structural changes require a clean full-state sync
  const lightweightDeltas: LightweightMarkDelta[] = [];
  for (const d of deltas) {
    if (!isLightweightMarkDelta(d)) {
      return {
        applied: false,
        requiresFullSync: true,
        students: input.students,
        examMarksStore: input.examMarksStore,
        examBreakdownsStore: input.examBreakdownsStore,
        examRemarksStore: input.examRemarksStore,
      };
    }
    lightweightDeltas.push(d);
  }

  const studentIdxMap = new Map<string, number>();
  for (let i = 0; i < input.students.length; i++) {
    studentIdxMap.set(input.students[i].id, i);
  }

  let nextStudents = input.students;
  let studentsCloned = false;
  let nextMarksStore = input.examMarksStore;
  let marksCloned = false;
  let nextBreakdownsStore = input.examBreakdownsStore;
  let breakdownsCloned = false;
  let nextRemarksStore = input.examRemarksStore;
  let remarksCloned = false;

  const ensureStudentClone = (idx: number): StudentReportRow => {
    if (!studentsCloned) {
      nextStudents = [...input.students];
      studentsCloned = true;
    }
    const existing = nextStudents[idx];
    const cloned: StudentReportRow = {
      ...existing,
      marks: { ...(existing.marks || {}) },
      breakdowns: existing.breakdowns ? { ...existing.breakdowns } : {},
      subjectRemarks: existing.subjectRemarks ? { ...existing.subjectRemarks } : {},
    };
    nextStudents[idx] = cloned;
    return cloned;
  };

  for (const delta of lightweightDeltas) {
    const stuIdx = studentIdxMap.get(delta.studentId);
    if (stuIdx === undefined) {
      return {
        applied: false,
        requiresFullSync: true,
        students: input.students,
        examMarksStore: input.examMarksStore,
        examBreakdownsStore: input.examBreakdownsStore,
        examRemarksStore: input.examRemarksStore,
      };
    }

    if (delta.kind === 'subject_mark' || delta.kind === 'internal_breakdown') {
      const examId = delta.examId;
      const subject = delta.subject;
      const markVal = delta.kind === 'subject_mark' ? delta.value : delta.total;
      const bdVal: SubjectBreakdown | undefined = delta.breakdown;

      if (!marksCloned) {
        nextMarksStore = { ...input.examMarksStore };
        marksCloned = true;
      }
      const examMarks = { ...(nextMarksStore[examId] || {}) };
      examMarks[delta.studentId] = {
        ...(examMarks[delta.studentId] || {}),
        [subject]: markVal,
      };
      nextMarksStore[examId] = examMarks;

      if (bdVal !== undefined || markVal === null) {
        if (!breakdownsCloned) {
          nextBreakdownsStore = { ...input.examBreakdownsStore };
          breakdownsCloned = true;
        }
        const examBds = { ...(nextBreakdownsStore[examId] || {}) };
        const stuBds = { ...(examBds[delta.studentId] || {}) };
        if (bdVal && markVal !== null) {
          stuBds[subject] = { ...bdVal };
        } else {
          delete stuBds[subject];
        }
        examBds[delta.studentId] = stuBds;
        nextBreakdownsStore[examId] = examBds;
      }

      if (examId === selectedExam) {
        const stu = ensureStudentClone(stuIdx);
        stu.marks[subject] = markVal;
        if (!stu.breakdowns) stu.breakdowns = {};
        if (bdVal && markVal !== null) {
          stu.breakdowns[subject] = { ...bdVal };
        } else if (markVal === null) {
          delete stu.breakdowns[subject];
        }
      }
    } else if (delta.kind === 'student_remark') {
      const examId = delta.examId || selectedExam;
      if (!remarksCloned) {
        nextRemarksStore = { ...input.examRemarksStore };
        remarksCloned = true;
      }
      const examRems = { ...(nextRemarksStore[examId] || {}) };
      const prevRem = examRems[delta.studentId] || { customRemarks: '', subjectRemarks: {} };
      if (delta.subject) {
        examRems[delta.studentId] = {
          ...prevRem,
          subjectRemarks: {
            ...(prevRem.subjectRemarks || {}),
            [delta.subject]: delta.remark,
          },
        };
      } else {
        examRems[delta.studentId] = {
          ...prevRem,
          customRemarks: delta.remark,
        };
      }
      nextRemarksStore[examId] = examRems;

      if (examId === selectedExam) {
        const stu = ensureStudentClone(stuIdx);
        if (delta.subject) {
          if (!stu.subjectRemarks) stu.subjectRemarks = {};
          stu.subjectRemarks[delta.subject] = delta.remark;
        } else {
          stu.customRemarks = delta.remark;
        }
      }
    } else if (delta.kind === 'student_patch') {
      const stu = ensureStudentClone(stuIdx);
      const p = delta.patch;
      if (p.rollNo !== undefined) stu.rollNo = p.rollNo;
      if (p.name !== undefined) stu.name = p.name;
      if (p.dob !== undefined) stu.dob = p.dob;
      if (p.fatherName !== undefined) stu.fatherName = p.fatherName;
      if (p.motherName !== undefined) stu.motherName = p.motherName;
      if (p.house !== undefined) stu.house = p.house;
      if (p.height !== undefined) stu.height = p.height;
      if (p.weight !== undefined) stu.weight = p.weight;
      if (p.attendance !== undefined) stu.attendance = p.attendance;
      if (p.photoUrl !== undefined) stu.photoUrl = p.photoUrl;
      if (p.coScholastic !== undefined) {
        stu.coScholastic = {
          ...(stu.coScholastic || {}),
          ...p.coScholastic,
        };
      }
    }
  }

  return {
    applied: true,
    requiresFullSync: false,
    students: nextStudents,
    examMarksStore: nextMarksStore,
    examBreakdownsStore: nextBreakdownsStore,
    examRemarksStore: nextRemarksStore,
  };
}
