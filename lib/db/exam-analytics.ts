import type { PersistedErpState } from '../erp-persistence';
import { resolveLiveExamId } from '../erp-persistence';
import {
  computeGrade,
  getEffectiveExamConfigForClass,
  type ExamConfig,
  type StudentReportRow,
} from '../report-card-types';

export interface GradeBucketCount {
  grade: string;
  count: number;
  percent: number;
}

export interface SubjectAnalyticsRow {
  subject: string;
  maxMarks: number;
  appearedCount: number;
  absentCount: number;
  pendingCount: number;
  averageMarks: number;
  averagePercent: number;
  highestMarks: number | null;
  lowestMarks: number | null;
  passCount: number;
  failCount: number;
  passRatePercent: number;
}

export interface StudentPerformanceEntry {
  studentId: string;
  rollNo: string;
  name: string;
  section: string;
  gradeLabel: string;
  totalObtained: number;
  totalMax: number;
  percentage: number;
  grade: string;
  failedSubjects: string[];
  absentSubjects: string[];
  rank: number;
}

export interface ClassPerformanceSummary {
  section: string;
  gradeLabel: string;
  studentCount: number;
  evaluatedCount: number;
  averagePercent: number;
  passCount: number;
  failCount: number;
  passRatePercent: number;
  distinctionCount: number;
  topScorePercent: number | null;
}

export interface ExamAnalyticsReport {
  examId: string;
  examTitle: string;
  sectionFilter: string | null;
  passThresholdPercent: number;
  availableExams: Array<{ id: string; title: string; isLive: boolean }>;
  availableSections: Array<{ section: string; gradeLabel: string }>;
  totalStudents: number;
  evaluatedStudents: number;
  overallAveragePercent: number;
  passCount: number;
  failCount: number;
  passRatePercent: number;
  distinctionCount: number;
  gradeDistribution: GradeBucketCount[];
  subjects: SubjectAnalyticsRow[];
  classes: ClassPerformanceSummary[];
  topPerformers: StudentPerformanceEntry[];
  needsAttention: StudentPerformanceEntry[];
  computedAt: number;
}

const GRADE_ORDER = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'D', 'E1', 'E2', 'E'];

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function getStudentMarkForExam(
  state: PersistedErpState,
  examId: string,
  student: StudentReportRow,
  subjectName: string
): number | 'AB' | null {
  const examMarks = state.examMarksStore?.[examId]?.[student.id];
  if (examMarks && subjectName in examMarks) {
    const v = examMarks[subjectName];
    if (v === 'AB') return 'AB';
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    return null;
  }
  if (state.selectedExam === examId && student.marks && subjectName in student.marks) {
    const v = student.marks[subjectName];
    if (v === 'AB') return 'AB';
    if (typeof v === 'number' && Number.isFinite(v)) return v;
  }
  return null;
}

export function computeExamAnalyticsReport(params: {
  state: PersistedErpState | null;
  examId?: string | null;
  sectionFilter?: string | null;
  allowedSections?: string[] | null;
  passThresholdPercent?: number;
  nowMs?: number;
}): ExamAnalyticsReport {
  const {
    state,
    examId: requestedExamId,
    sectionFilter: rawSectionFilter,
    allowedSections,
    nowMs = Date.now(),
  } = params;

  const passThreshold = Math.max(
    1,
    Math.min(100, Number.isFinite(params.passThresholdPercent) ? Number(params.passThresholdPercent) : 33)
  );

  const examConfigs: Record<string, ExamConfig> = state?.examConfigs || {};
  const examIds = Object.keys(examConfigs);
  const liveExamId = state ? resolveLiveExamId(state) : null;

  const availableExams = examIds.map((id) => ({
    id,
    title: examConfigs[id]?.name || examConfigs[id]?.code || id,
    isLive: liveExamId === id,
  }));

  const targetExamId =
    (requestedExamId && examConfigs[requestedExamId] ? requestedExamId : null) ||
    (liveExamId && examConfigs[liveExamId] ? liveExamId : null) ||
    (state?.selectedExam && examConfigs[state.selectedExam] ? state.selectedExam : null) ||
    examIds[0] ||
    '';

  const baseExamConfig = targetExamId ? examConfigs[targetExamId] : undefined;
  const students = Array.isArray(state?.students) ? state!.students : [];
  const classDefs = Array.isArray(state?.classes) ? state!.classes : [];

  const allowedSet =
    Array.isArray(allowedSections) && allowedSections.length > 0
      ? new Set(allowedSections.map((s) => s.trim().toLowerCase()))
      : null;

  // Build ordered list of sections
  const sectionMap = new Map<string, { section: string; gradeLabel: string }>();
  for (const cls of classDefs) {
    const sec = (cls.section || '').trim();
    if (!sec) continue;
    const key = sec.toLowerCase();
    if (allowedSet && !allowedSet.has(key)) continue;
    if (!sectionMap.has(key)) {
      const grade = (cls.grade || '').trim();
      sectionMap.set(key, {
        section: sec,
        gradeLabel: grade ? `${grade} · ${sec}` : sec,
      });
    }
  }
  for (const stu of students) {
    const sec = (stu.section || '').trim();
    if (!sec) continue;
    const key = sec.toLowerCase();
    if (allowedSet && !allowedSet.has(key)) continue;
    if (!sectionMap.has(key)) {
      sectionMap.set(key, {
        section: sec,
        gradeLabel: stu.class ? `Class ${stu.class} · ${sec}` : sec,
      });
    }
  }

  const availableSections = Array.from(sectionMap.values());
  const normalizedFilter = (rawSectionFilter || '').trim().toLowerCase();
  const activeSectionFilter =
    normalizedFilter && normalizedFilter !== 'all' && sectionMap.has(normalizedFilter)
      ? sectionMap.get(normalizedFilter)!.section
      : null;

  const filteredStudents = students.filter((stu) => {
    const key = (stu.section || '').trim().toLowerCase();
    if (allowedSet && !allowedSet.has(key)) return false;
    if (activeSectionFilter && key !== activeSectionFilter.toLowerCase()) return false;
    return true;
  });

  // Per-subject accumulators
  const subjectStatsMap = new Map<
    string,
    {
      subject: string;
      maxMarks: number;
      appearedCount: number;
      absentCount: number;
      pendingCount: number;
      sumMarks: number;
      sumPercent: number;
      highestMarks: number | null;
      lowestMarks: number | null;
      passCount: number;
      failCount: number;
    }
  >();

  // Per-class accumulators
  const classAccMap = new Map<
    string,
    {
      section: string;
      gradeLabel: string;
      studentCount: number;
      evaluatedCount: number;
      sumPercent: number;
      passCount: number;
      failCount: number;
      distinctionCount: number;
      topScorePercent: number | null;
    }
  >();

  for (const secInfo of availableSections) {
    if (activeSectionFilter && secInfo.section.toLowerCase() !== activeSectionFilter.toLowerCase()) {
      continue;
    }
    classAccMap.set(secInfo.section.toLowerCase(), {
      section: secInfo.section,
      gradeLabel: secInfo.gradeLabel,
      studentCount: 0,
      evaluatedCount: 0,
      sumPercent: 0,
      passCount: 0,
      failCount: 0,
      distinctionCount: 0,
      topScorePercent: null,
    });
  }

  const gradeCounts = new Map<string, number>();
  const evaluatedEntries: StudentPerformanceEntry[] = [];

  for (const stu of filteredStudents) {
    const secKey = (stu.section || '').trim().toLowerCase();
    const secInfo = sectionMap.get(secKey);
    const gradeLabel = secInfo?.gradeLabel || stu.section || '(Unassigned)';

    if (!classAccMap.has(secKey)) {
      classAccMap.set(secKey, {
        section: stu.section || '(Unassigned)',
        gradeLabel,
        studentCount: 0,
        evaluatedCount: 0,
        sumPercent: 0,
        passCount: 0,
        failCount: 0,
        distinctionCount: 0,
        topScorePercent: null,
      });
    }
    const clsAcc = classAccMap.get(secKey)!;
    clsAcc.studentCount += 1;

    if (!state || !baseExamConfig) continue;

    const effectiveConfig = getEffectiveExamConfigForClass(baseExamConfig, stu.section || '', classDefs);
    const subjects = Array.isArray(effectiveConfig?.subjects) ? effectiveConfig.subjects : [];

    let totalObtained = 0;
    let totalMax = 0;
    let numericSubjectsCount = 0;
    const failedSubjects: string[] = [];
    const absentSubjects: string[] = [];

    for (const sub of subjects) {
      const subName = (sub?.name || '').trim();
      const subMax = typeof sub?.maxMarks === 'number' && sub.maxMarks > 0 ? sub.maxMarks : 100;
      if (!subName) continue;

      const subKey = subName.toLowerCase();
      if (!subjectStatsMap.has(subKey)) {
        subjectStatsMap.set(subKey, {
          subject: subName,
          maxMarks: subMax,
          appearedCount: 0,
          absentCount: 0,
          pendingCount: 0,
          sumMarks: 0,
          sumPercent: 0,
          highestMarks: null,
          lowestMarks: null,
          passCount: 0,
          failCount: 0,
        });
      }
      const subAcc = subjectStatsMap.get(subKey)!;

      const mark = getStudentMarkForExam(state, targetExamId, stu, subName);
      if (mark === 'AB') {
        subAcc.absentCount += 1;
        absentSubjects.push(subName);
        totalMax += subMax;
      } else if (typeof mark === 'number') {
        subAcc.appearedCount += 1;
        subAcc.sumMarks += mark;
        const pct = (mark / subMax) * 100;
        subAcc.sumPercent += pct;
        if (subAcc.highestMarks === null || mark > subAcc.highestMarks) subAcc.highestMarks = mark;
        if (subAcc.lowestMarks === null || mark < subAcc.lowestMarks) subAcc.lowestMarks = mark;

        if (pct >= passThreshold) {
          subAcc.passCount += 1;
        } else {
          subAcc.failCount += 1;
          failedSubjects.push(subName);
        }

        totalObtained += mark;
        totalMax += subMax;
        numericSubjectsCount += 1;
      } else {
        subAcc.pendingCount += 1;
      }
    }

    if (numericSubjectsCount > 0 && totalMax > 0) {
      const percentage = round1((totalObtained / totalMax) * 100);
      const grade = computeGrade(percentage);
      gradeCounts.set(grade, (gradeCounts.get(grade) || 0) + 1);

      const passed = percentage >= passThreshold && failedSubjects.length === 0;
      clsAcc.evaluatedCount += 1;
      clsAcc.sumPercent += percentage;
      if (passed) clsAcc.passCount += 1;
      else clsAcc.failCount += 1;
      if (percentage >= 90) clsAcc.distinctionCount += 1;
      if (clsAcc.topScorePercent === null || percentage > clsAcc.topScorePercent) {
        clsAcc.topScorePercent = percentage;
      }

      evaluatedEntries.push({
        studentId: stu.id,
        rollNo: stu.rollNo || '',
        name: stu.name || stu.id,
        section: stu.section || '',
        gradeLabel,
        totalObtained: round1(totalObtained),
        totalMax: round1(totalMax),
        percentage,
        grade,
        failedSubjects,
        absentSubjects,
        rank: 0,
      });
    }
  }

  // Sort evaluated entries by percentage descending to assign ranks
  evaluatedEntries.sort((a, b) => {
    if (b.percentage !== a.percentage) return b.percentage - a.percentage;
    if (b.totalObtained !== a.totalObtained) return b.totalObtained - a.totalObtained;
    return a.name.localeCompare(b.name);
  });

  let currentRank = 0;
  let prevPct: number | null = null;
  evaluatedEntries.forEach((entry, idx) => {
    if (prevPct === null || entry.percentage !== prevPct) {
      currentRank = idx + 1;
      prevPct = entry.percentage;
    }
    entry.rank = currentRank;
  });

  const evaluatedCount = evaluatedEntries.length;
  const overallAveragePercent =
    evaluatedCount > 0
      ? round1(evaluatedEntries.reduce((sum, e) => sum + e.percentage, 0) / evaluatedCount)
      : 0;

  let passCount = 0;
  let failCount = 0;
  let distinctionCount = 0;
  for (const e of evaluatedEntries) {
    const passed = e.percentage >= passThreshold && e.failedSubjects.length === 0;
    if (passed) passCount += 1;
    else failCount += 1;
    if (e.percentage >= 90) distinctionCount += 1;
  }

  const passRatePercent = evaluatedCount > 0 ? round1((passCount / evaluatedCount) * 100) : 0;

  const gradeDistribution: GradeBucketCount[] = Array.from(gradeCounts.entries())
    .sort((a, b) => {
      const ia = GRADE_ORDER.indexOf(a[0]);
      const ib = GRADE_ORDER.indexOf(b[0]);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a[0].localeCompare(b[0]);
    })
    .map(([grade, count]) => ({
      grade,
      count,
      percent: evaluatedCount > 0 ? round1((count / evaluatedCount) * 100) : 0,
    }));

  const subjects: SubjectAnalyticsRow[] = Array.from(subjectStatsMap.values()).map((s) => ({
    subject: s.subject,
    maxMarks: s.maxMarks,
    appearedCount: s.appearedCount,
    absentCount: s.absentCount,
    pendingCount: s.pendingCount,
    averageMarks: s.appearedCount > 0 ? round1(s.sumMarks / s.appearedCount) : 0,
    averagePercent: s.appearedCount > 0 ? round1(s.sumPercent / s.appearedCount) : 0,
    highestMarks: s.highestMarks,
    lowestMarks: s.lowestMarks,
    passCount: s.passCount,
    failCount: s.failCount,
    passRatePercent: s.appearedCount > 0 ? round1((s.passCount / s.appearedCount) * 100) : 0,
  }));

  const classes: ClassPerformanceSummary[] = Array.from(classAccMap.values()).map((c) => ({
    section: c.section,
    gradeLabel: c.gradeLabel,
    studentCount: c.studentCount,
    evaluatedCount: c.evaluatedCount,
    averagePercent: c.evaluatedCount > 0 ? round1(c.sumPercent / c.evaluatedCount) : 0,
    passCount: c.passCount,
    failCount: c.failCount,
    passRatePercent: c.evaluatedCount > 0 ? round1((c.passCount / c.evaluatedCount) * 100) : 0,
    distinctionCount: c.distinctionCount,
    topScorePercent: c.topScorePercent,
  }));

  const topPerformers = evaluatedEntries.slice(0, 10);
  const needsAttention = evaluatedEntries
    .filter((e) => e.percentage < Math.max(40, passThreshold) || e.failedSubjects.length > 0)
    .sort((a, b) => a.percentage - b.percentage)
    .slice(0, 15);

  return {
    examId: targetExamId,
    examTitle: baseExamConfig?.name || baseExamConfig?.code || targetExamId || 'No Exam Configured',
    sectionFilter: activeSectionFilter,
    passThresholdPercent: passThreshold,
    availableExams,
    availableSections,
    totalStudents: filteredStudents.length,
    evaluatedStudents: evaluatedCount,
    overallAveragePercent,
    passCount,
    failCount,
    passRatePercent,
    distinctionCount,
    gradeDistribution,
    subjects,
    classes,
    topPerformers,
    needsAttention,
    computedAt: nowMs,
  };
}
