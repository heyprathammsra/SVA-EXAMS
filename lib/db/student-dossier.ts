import type { PersistedErpState } from '../erp-persistence';
import {
  computeGrade,
  getEffectiveExamConfigForClass,
  type ExamConfig,
  type StudentReportRow,
} from '../report-card-types';

export interface DossierExamSubjectMark {
  subject: string;
  mark: number | 'AB' | null;
  maxMarks: number;
  percent: number | null;
}

export interface DossierExamRecord {
  examId: string;
  examTitle: string;
  totalObtained: number;
  totalMax: number;
  percentage: number | null;
  grade: string;
  classRank: number | null;
  classSize: number;
  absentCount: number;
  failedSubjects: string[];
  classTeacherRemark: string;
  subjects: DossierExamSubjectMark[];
}

export interface DossierSubjectSummary {
  subject: string;
  examsEvaluated: number;
  averagePercent: number;
  highestPercent: number;
  lowestPercent: number;
  trendDelta: number | null;
}

export interface StudentAcademicDossier {
  student: {
    id: string;
    rollNo: string;
    name: string;
    admissionNo: string;
    class: string;
    section: string;
    gradeLabel: string;
    dob: string;
    fatherName: string;
    motherName: string;
    house: string;
    attendance: string;
    photoUrl: string;
  };
  examsCount: number;
  evaluatedExamsCount: number;
  cumulativeAveragePercent: number | null;
  cumulativeGrade: string;
  exams: DossierExamRecord[];
  subjectMastery: DossierSubjectSummary[];
  generatedAt: number;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function readStudentMark(
  state: PersistedErpState,
  examId: string,
  stu: StudentReportRow,
  subjectName: string
): number | 'AB' | null {
  const examMarks = state.examMarksStore?.[examId]?.[stu.id];
  if (examMarks && subjectName in examMarks) {
    const v = examMarks[subjectName];
    if (v === 'AB') return 'AB';
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    return null;
  }
  if (state.selectedExam === examId && stu.marks && subjectName in stu.marks) {
    const v = stu.marks[subjectName];
    if (v === 'AB') return 'AB';
    if (typeof v === 'number' && Number.isFinite(v)) return v;
  }
  return null;
}

function computePeerPercentages(
  state: PersistedErpState,
  examId: string,
  baseConfig: ExamConfig,
  peers: StudentReportRow[]
): Map<string, number> {
  const map = new Map<string, number>();
  for (const peer of peers) {
    const eff = getEffectiveExamConfigForClass(baseConfig, peer.section || '', state.classes);
    let obtained = 0;
    let totalMax = 0;
    let numericCount = 0;
    for (const sub of eff?.subjects || []) {
      const subName = (sub?.name || '').trim();
      const subMax = typeof sub?.maxMarks === 'number' && sub.maxMarks > 0 ? sub.maxMarks : 100;
      if (!subName) continue;
      const val = readStudentMark(state, examId, peer, subName);
      if (val === 'AB') {
        totalMax += subMax;
      } else if (typeof val === 'number') {
        obtained += val;
        totalMax += subMax;
        numericCount += 1;
      }
    }
    if (numericCount > 0 && totalMax > 0) {
      map.set(peer.id, round1((obtained / totalMax) * 100));
    }
  }
  return map;
}

/**
 * Builds a complete multi-exam longitudinal academic dossier & subject mastery transcript
 * for a single student directly from persisted ERP state.
 */
export function buildStudentAcademicDossier(params: {
  state: PersistedErpState | null;
  studentId: string;
  nowMs?: number;
}): StudentAcademicDossier | null {
  const { state, studentId, nowMs = Date.now() } = params;
  if (!state || !studentId) return null;

  const students = Array.isArray(state.students) ? state.students : [];
  const student = students.find((s) => s.id === studentId);
  if (!student) return null;

  const classDef = (state.classes || []).find(
    (c) => (c.section || '').trim().toLowerCase() === (student.section || '').trim().toLowerCase()
  );
  const gradeLabel = classDef?.grade
    ? `${classDef.grade} · ${classDef.section}`
    : student.class
      ? `Class ${student.class} · ${student.section}`
      : student.section || '(Unassigned)';

  const sectionPeers = students.filter(
    (s) => (s.section || '').trim().toLowerCase() === (student.section || '').trim().toLowerCase()
  );

  const examConfigs = state.examConfigs || {};
  const examIds = Object.keys(examConfigs);
  const exams: DossierExamRecord[] = [];
  const subjectHistory = new Map<string, number[]>();

  for (const examId of examIds) {
    const baseConfig = examConfigs[examId];
    if (!baseConfig) continue;

    const eff = getEffectiveExamConfigForClass(baseConfig, student.section || '', state.classes);
    const subjectsList = Array.isArray(eff?.subjects) ? eff.subjects : [];

    let totalObtained = 0;
    let totalMax = 0;
    let numericCount = 0;
    let absentCount = 0;
    const failedSubjects: string[] = [];
    const subjects: DossierExamSubjectMark[] = [];

    for (const sub of subjectsList) {
      const subName = (sub?.name || '').trim();
      const subMax = typeof sub?.maxMarks === 'number' && sub.maxMarks > 0 ? sub.maxMarks : 100;
      const passMarks =
        typeof sub?.passMarks === 'number' && sub.passMarks > 0
          ? sub.passMarks
          : Math.ceil(subMax * 0.33);
      if (!subName) continue;

      const val = readStudentMark(state, examId, student, subName);
      if (val === 'AB') {
        absentCount += 1;
        totalMax += subMax;
        subjects.push({ subject: subName, mark: 'AB', maxMarks: subMax, percent: null });
      } else if (typeof val === 'number') {
        const pct = round1((val / subMax) * 100);
        totalObtained += val;
        totalMax += subMax;
        numericCount += 1;
        if (val < passMarks) failedSubjects.push(subName);
        subjects.push({ subject: subName, mark: val, maxMarks: subMax, percent: pct });

        const hist = subjectHistory.get(subName) || [];
        hist.push(pct);
        subjectHistory.set(subName, hist);
      } else {
        subjects.push({ subject: subName, mark: null, maxMarks: subMax, percent: null });
      }
    }

    const percentage =
      numericCount > 0 && totalMax > 0 ? round1((totalObtained / totalMax) * 100) : null;
    const grade = percentage !== null ? computeGrade(percentage) : '—';

    let classRank: number | null = null;
    if (percentage !== null) {
      const peerPctMap = computePeerPercentages(state, examId, baseConfig, sectionPeers);
      let higherCount = 0;
      for (const peerPct of peerPctMap.values()) {
        if (peerPct > percentage) higherCount += 1;
      }
      classRank = higherCount + 1;
    }

    const examRem = state.examRemarksStore?.[examId]?.[student.id];
    const classTeacherRemark =
      (examRem?.customRemarks ??
        (state.selectedExam === examId ? student.customRemarks : '') ??
        '').trim();

    exams.push({
      examId,
      examTitle: baseConfig.name || baseConfig.code || examId,
      totalObtained: round1(totalObtained),
      totalMax: round1(totalMax),
      percentage,
      grade,
      classRank,
      classSize: sectionPeers.length,
      absentCount,
      failedSubjects,
      classTeacherRemark,
      subjects,
    });
  }

  const evaluated = exams.filter((e) => e.percentage !== null);
  const cumulativeAveragePercent =
    evaluated.length > 0
      ? round1(evaluated.reduce((sum, e) => sum + (e.percentage || 0), 0) / evaluated.length)
      : null;

  const subjectMastery: DossierSubjectSummary[] = Array.from(subjectHistory.entries()).map(
    ([subject, pcts]) => {
      const avg = round1(pcts.reduce((s, p) => s + p, 0) / pcts.length);
      const highest = Math.max(...pcts);
      const lowest = Math.min(...pcts);
      const trendDelta = pcts.length >= 2 ? round1(pcts[pcts.length - 1] - pcts[0]) : null;
      return {
        subject,
        examsEvaluated: pcts.length,
        averagePercent: avg,
        highestPercent: highest,
        lowestPercent: lowest,
        trendDelta,
      };
    }
  );

  return {
    student: {
      id: student.id,
      rollNo: student.rollNo || '',
      name: student.name || '',
      admissionNo: student.admissionNo || '',
      class: student.class || '',
      section: student.section || '',
      gradeLabel,
      dob: student.dob || '',
      fatherName: student.fatherName || '',
      motherName: student.motherName || '',
      house: student.house || '',
      attendance: student.attendance || '',
      photoUrl: student.photoUrl || '',
    },
    examsCount: exams.length,
    evaluatedExamsCount: evaluated.length,
    cumulativeAveragePercent,
    cumulativeGrade:
      cumulativeAveragePercent !== null ? computeGrade(cumulativeAveragePercent) : '—',
    exams,
    subjectMastery,
    generatedAt: nowMs,
  };
}
