import {
  ClassDefinition,
  ExamConfig,
  StudentReportRow,
  computeStudentResult,
  getEffectiveExamConfigForClass,
  hasCsInPtExam,
  isPtExam,
} from '@/lib/report-card-types';
import {
  ExamBreakdownsStore,
  ExamMarksStore,
  getGradeForSection,
} from '@/lib/erp-persistence';

export interface ExamTrajectoryPoint {
  examId: string;
  label: string;
  code: string;
  gradedCount: number;
  totalStudents: number;
  avgPct: number | null;
  medianPct: number | null;
  highestPct: number | null;
  lowestPct: number | null;
  passRate: number | null;
  passCount: number;
}

export interface SubjectComparisonMetric {
  subject: string;
  baselineAvg: number | null;
  targetAvg: number | null;
  delta: number | null;
  baselineCount: number;
  targetCount: number;
  targetPassRate: number | null;
  targetMaxMarks: number;
}

export interface GradeBucketMetric {
  grade: string;
  count: number;
  pct: number;
}

export interface StudentExamScorePoint {
  examId: string;
  code: string;
  pct: number | null;
  grade: string;
}

export interface StudentProgressRow {
  studentId: string;
  rollNo: string;
  name: string;
  section: string;
  baselinePct: number | null;
  targetPct: number | null;
  delta: number | null;
  targetGrade: string;
  targetStatus: 'PASS' | 'FAIL' | 'INCOMPLETE';
  targetRank: number | null;
  failedSubjectsCount: number;
  trajectory: StudentExamScorePoint[];
  needsAttention: boolean;
  attentionReason: string | null;
  subjectScores: Record<
    string,
    {
      baselinePct: number | null;
      targetPct: number | null;
      delta: number | null;
      targetObtained: number | 'AB' | null;
      targetMax: number;
    }
  >;
}

export interface ClassAnalyticsSnapshot {
  orderedExamIds: string[];
  examTrajectories: ExamTrajectoryPoint[];
  recommendedBaselineExamId: string | null;
  recommendedTargetExamId: string | null;
  baselineExamId: string | null;
  targetExamId: string | null;
  studentCount: number;
  gradedInTarget: number;
  targetAvgPct: number | null;
  baselineAvgPct: number | null;
  avgDelta: number | null;
  targetPassRate: number | null;
  targetPassCount: number;
  improvedCount: number;
  declinedCount: number;
  steadyCount: number;
  attentionCount: number;
  subjectComparisons: SubjectComparisonMetric[];
  gradeDistribution: GradeBucketMetric[];
  studentRows: StudentProgressRow[];
  availableSubjects: string[];
}

const CANONICAL_EXAM_ORDER: Record<string, number> = {
  'PT-1': 1,
  PT1: 1,
  'UT-1': 1,
  'PT-2': 2,
  PT2: 2,
  'UT-2': 2,
  'SA-1': 3,
  SA1: 3,
  'TERM-1': 3,
  'HALF-YEARLY': 3,
  'PT-3': 4,
  PT3: 4,
  'UT-3': 4,
  'PT-4': 5,
  PT4: 5,
  'UT-4': 5,
  'SA-2': 6,
  SA2: 6,
  'TERM-2': 6,
  ANNUAL: 6,
  FINAL: 6,
};

const GRADE_BUCKETS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'D', 'E'] as const;

export function sortExamIdsChronologically(
  examIds: string[],
  examConfigs: Record<string, ExamConfig>
): string[] {
  return [...examIds].sort((a, b) => {
    const codeA = (examConfigs[a]?.code || a).trim().toUpperCase();
    const codeB = (examConfigs[b]?.code || b).trim().toUpperCase();
    const rankA = CANONICAL_EXAM_ORDER[codeA] ?? CANONICAL_EXAM_ORDER[a.toUpperCase()] ?? 50;
    const rankB = CANONICAL_EXAM_ORDER[codeB] ?? CANONICAL_EXAM_ORDER[b.toUpperCase()] ?? 50;
    if (rankA !== rankB) return rankA - rankB;
    return a.localeCompare(b, undefined, { numeric: true });
  });
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function computeMedian(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return round1(sorted[mid]);
  return round1((sorted[mid - 1] + sorted[mid]) / 2);
}

function normalizeGradeBucket(grade: string): string {
  const g = (grade || '').trim().toUpperCase();
  if (g === 'E1' || g === 'E2' || g === 'E') return 'E';
  if ((GRADE_BUCKETS as readonly string[]).includes(g)) return g;
  return 'E';
}

function getSubjectsForStudentExam(params: {
  examId: string;
  examConfig: ExamConfig;
  section: string;
  classes: ClassDefinition[];
}) {
  const { examId, examConfig, section, classes } = params;
  const effective = getEffectiveExamConfigForClass(examConfig, section, classes);
  const grade = getGradeForSection(classes, section);
  if (isPtExam(examConfig.code || examId) && !hasCsInPtExam(section, grade)) {
    return effective.subjects.filter((s) => {
      const lower = s.name.trim().toLowerCase();
      return lower !== 'computer science' && lower !== 'cs';
    });
  }
  return effective.subjects;
}

export function computeClassAnalyticsSnapshot(params: {
  students: StudentReportRow[];
  classes: ClassDefinition[];
  examConfigs: Record<string, ExamConfig>;
  visibleExamIds: string[];
  examMarksStore: ExamMarksStore;
  examBreakdownsStore: ExamBreakdownsStore;
  activeExamId: string;
  baselineExamId?: string | null;
  targetExamId?: string | null;
  allowedSubjectNames?: string[] | null;
}): ClassAnalyticsSnapshot {
  const {
    students,
    classes,
    examConfigs,
    visibleExamIds,
    examMarksStore,
    examBreakdownsStore,
    activeExamId,
    allowedSubjectNames,
  } = params;

  const allowedSet =
    allowedSubjectNames && allowedSubjectNames.length > 0
      ? new Set(allowedSubjectNames.map((s) => s.trim().toLowerCase()))
      : null;

  const orderedExamIds = sortExamIdsChronologically(
    visibleExamIds.filter((id) => Boolean(examConfigs[id])),
    examConfigs
  );

  // Per-exam student results cache: examId -> studentId -> ComputedStudentResult
  type ExamStudentEval = {
    pct: number | null;
    grade: string;
    status: 'PASS' | 'FAIL' | 'INCOMPLETE';
    failedSubjectsCount: number;
    subjectPcts: Map<string, { pct: number | null; obtained: number | 'AB' | null; maxMarks: number; passed: boolean }>;
  };

  const perExamEvals = new Map<string, Map<string, ExamStudentEval>>();
  const examTrajectories: ExamTrajectoryPoint[] = [];

  for (const examId of orderedExamIds) {
    const cfg = examConfigs[examId];
    const marksBucket = examMarksStore[examId] || {};
    const bdBucket = examBreakdownsStore[examId] || {};
    const evalMap = new Map<string, ExamStudentEval>();

    const gradedPcts: number[] = [];
    let passCount = 0;

    for (const stu of students) {
      const examMarks =
        examId === activeExamId
          ? { ...(marksBucket[stu.id] || {}), ...(stu.marks || {}) }
          : marksBucket[stu.id] || {};
      const examBds =
        examId === activeExamId
          ? { ...(bdBucket[stu.id] || {}), ...(stu.breakdowns || {}) }
          : bdBucket[stu.id] || {};

      const allSubjects = getSubjectsForStudentExam({
        examId,
        examConfig: cfg,
        section: stu.section,
        classes,
      });

      const studentForExam: StudentReportRow = {
        ...stu,
        marks: examMarks,
        breakdowns: examBds,
      };

      const computed = computeStudentResult(
        studentForExam,
        allSubjects,
        cfg.totalFormula,
        cfg.customFormula,
        cfg.resultCriteria
      );

      const subjectPcts = new Map<
        string,
        { pct: number | null; obtained: number | 'AB' | null; maxMarks: number; passed: boolean }
      >();

      let scopedPctSum = 0;
      let scopedCount = 0;

      for (const sd of computed.subjectDetails) {
        if (allowedSet && !allowedSet.has(sd.name.trim().toLowerCase())) {
          continue;
        }
        const pct =
          typeof sd.obtained === 'number' && sd.maxMarks > 0
            ? round1((sd.obtained / sd.maxMarks) * 100)
            : null;
        subjectPcts.set(sd.name, {
          pct,
          obtained: sd.obtained,
          maxMarks: sd.maxMarks,
          passed: sd.status === 'PASS',
        });
        if (pct !== null) {
          scopedPctSum += pct;
          scopedCount += 1;
        }
      }

      // If teacher is scoped to specific subjects (non-class-teacher), compute their subject average;
      // otherwise use the official overall exam percentage when at least one mark is entered.
      const hasAnyGradedMark = computed.subjectDetails.some(
        (sd) => typeof sd.obtained === 'number'
      );
      const effectivePct = allowedSet
        ? scopedCount > 0
          ? round1(scopedPctSum / scopedCount)
          : null
        : hasAnyGradedMark
        ? round1(computed.percentage)
        : null;

      const effectiveStatus: 'PASS' | 'FAIL' | 'INCOMPLETE' =
        effectivePct === null
          ? 'INCOMPLETE'
          : computed.status === 'PASS'
          ? 'PASS'
          : 'FAIL';

      if (effectivePct !== null) {
        gradedPcts.push(effectivePct);
        if (effectiveStatus === 'PASS') {
          passCount += 1;
        }
      }

      const failedSubjectsCount = computed.subjectDetails.filter(
        (sd) => sd.status === 'FAIL' || sd.status === 'ABSENT'
      ).length;

      evalMap.set(stu.id, {
        pct: effectivePct,
        grade: effectivePct !== null ? computed.grade : '-',
        status: effectiveStatus,
        failedSubjectsCount,
        subjectPcts,
      });
    }

    perExamEvals.set(examId, evalMap);

    const gradedCount = gradedPcts.length;
    const avgPct =
      gradedCount > 0
        ? round1(gradedPcts.reduce((acc, v) => acc + v, 0) / gradedCount)
        : null;

    examTrajectories.push({
      examId,
      label: cfg.name || examId,
      code: cfg.code || examId,
      gradedCount,
      totalStudents: students.length,
      avgPct,
      medianPct: computeMedian(gradedPcts),
      highestPct: gradedCount > 0 ? round1(Math.max(...gradedPcts)) : null,
      lowestPct: gradedCount > 0 ? round1(Math.min(...gradedPcts)) : null,
      passRate: gradedCount > 0 ? round1((passCount / gradedCount) * 100) : null,
      passCount,
    });
  }

  // Pick smart defaults: the two most recent exams that actually have entered marks
  const populatedTrajectories = examTrajectories.filter((t) => t.gradedCount > 0);
  let recommendedTargetExamId: string | null = null;
  let recommendedBaselineExamId: string | null = null;

  if (populatedTrajectories.length >= 2) {
    recommendedTargetExamId = populatedTrajectories[populatedTrajectories.length - 1].examId;
    recommendedBaselineExamId = populatedTrajectories[populatedTrajectories.length - 2].examId;
  } else if (populatedTrajectories.length === 1) {
    recommendedTargetExamId = populatedTrajectories[0].examId;
    const idx = orderedExamIds.indexOf(recommendedTargetExamId);
    recommendedBaselineExamId =
      idx > 0
        ? orderedExamIds[idx - 1]
        : orderedExamIds.length > 1
        ? orderedExamIds[1]
        : null;
  } else if (orderedExamIds.length >= 2) {
    recommendedBaselineExamId = orderedExamIds[0];
    recommendedTargetExamId = orderedExamIds[1];
  } else if (orderedExamIds.length === 1) {
    recommendedTargetExamId = orderedExamIds[0];
  }

  const targetExamId =
    params.targetExamId && orderedExamIds.includes(params.targetExamId)
      ? params.targetExamId
      : recommendedTargetExamId;
  const baselineExamId =
    params.baselineExamId && orderedExamIds.includes(params.baselineExamId)
      ? params.baselineExamId
      : recommendedBaselineExamId;

  const targetTrajectory = examTrajectories.find((t) => t.examId === targetExamId) || null;
  const baselineTrajectory = examTrajectories.find((t) => t.examId === baselineExamId) || null;

  const targetEvals = targetExamId ? perExamEvals.get(targetExamId) : undefined;
  const baselineEvals = baselineExamId ? perExamEvals.get(baselineExamId) : undefined;

  // Compute rank inside target exam
  const targetRankMap = new Map<string, number>();
  if (targetEvals) {
    const scored = Array.from(targetEvals.entries())
      .filter(([, ev]) => ev.pct !== null)
      .sort((a, b) => (b[1].pct ?? -1) - (a[1].pct ?? -1));
    let currentRank = 0;
    let prevPct: number | null = null;
    scored.forEach(([stuId, ev], idx) => {
      if (prevPct === null || ev.pct !== prevPct) {
        currentRank = idx + 1;
        prevPct = ev.pct;
      }
      targetRankMap.set(stuId, currentRank);
    });
  }

  // Collect all visible subject names across baseline & target
  const subjectNamesOrdered: string[] = [];
  const seenSubjects = new Set<string>();
  const registerSubjectsFromMap = (evalMap?: Map<string, ExamStudentEval>) => {
    if (!evalMap) return;
    for (const ev of evalMap.values()) {
      for (const subName of ev.subjectPcts.keys()) {
        if (!seenSubjects.has(subName)) {
          seenSubjects.add(subName);
          subjectNamesOrdered.push(subName);
        }
      }
    }
  };
  registerSubjectsFromMap(targetEvals);
  registerSubjectsFromMap(baselineEvals);

  // Subject-wise comparison metrics
  const subjectComparisons: SubjectComparisonMetric[] = subjectNamesOrdered.map((subName) => {
    let baseSum = 0;
    let baseCnt = 0;
    let tgtSum = 0;
    let tgtCnt = 0;
    let tgtPass = 0;
    let tgtMax = 100;

    for (const stu of students) {
      const bSub = baselineEvals?.get(stu.id)?.subjectPcts.get(subName);
      if (bSub && bSub.pct !== null) {
        baseSum += bSub.pct;
        baseCnt += 1;
      }
      const tSub = targetEvals?.get(stu.id)?.subjectPcts.get(subName);
      if (tSub) {
        tgtMax = tSub.maxMarks;
        if (tSub.pct !== null) {
          tgtSum += tSub.pct;
          tgtCnt += 1;
          if (tSub.passed) tgtPass += 1;
        }
      }
    }

    const baselineAvg = baseCnt > 0 ? round1(baseSum / baseCnt) : null;
    const targetAvg = tgtCnt > 0 ? round1(tgtSum / tgtCnt) : null;
    const delta =
      baselineAvg !== null && targetAvg !== null ? round1(targetAvg - baselineAvg) : null;

    return {
      subject: subName,
      baselineAvg,
      targetAvg,
      delta,
      baselineCount: baseCnt,
      targetCount: tgtCnt,
      targetPassRate: tgtCnt > 0 ? round1((tgtPass / tgtCnt) * 100) : null,
      targetMaxMarks: tgtMax,
    };
  });

  // Grade distribution in Target exam
  const gradeCounts: Record<string, number> = {};
  for (const g of GRADE_BUCKETS) gradeCounts[g] = 0;
  let gradedInTarget = 0;
  if (targetEvals) {
    for (const ev of targetEvals.values()) {
      if (ev.pct !== null) {
        gradedInTarget += 1;
        const bucket = normalizeGradeBucket(ev.grade);
        gradeCounts[bucket] = (gradeCounts[bucket] || 0) + 1;
      }
    }
  }
  const gradeDistribution: GradeBucketMetric[] = GRADE_BUCKETS.map((grade) => ({
    grade,
    count: gradeCounts[grade] || 0,
    pct: gradedInTarget > 0 ? round1(((gradeCounts[grade] || 0) / gradedInTarget) * 100) : 0,
  }));

  // Per-student progress rows
  let improvedCount = 0;
  let declinedCount = 0;
  let steadyCount = 0;
  let attentionCount = 0;

  const studentRows: StudentProgressRow[] = students.map((stu) => {
    const baseEv = baselineEvals?.get(stu.id);
    const tgtEv = targetEvals?.get(stu.id);
    const baselinePct = baseEv?.pct ?? null;
    const targetPct = tgtEv?.pct ?? null;
    const delta =
      baselinePct !== null && targetPct !== null && baselineExamId !== targetExamId
        ? round1(targetPct - baselinePct)
        : null;

    if (delta !== null) {
      if (delta >= 1.5) improvedCount += 1;
      else if (delta <= -1.5) declinedCount += 1;
      else steadyCount += 1;
    }

    const trajectory: StudentExamScorePoint[] = orderedExamIds.map((exId) => {
      const ev = perExamEvals.get(exId)?.get(stu.id);
      return {
        examId: exId,
        code: examConfigs[exId]?.code || exId,
        pct: ev?.pct ?? null,
        grade: ev?.grade || '-',
      };
    });

    const subjectScores: StudentProgressRow['subjectScores'] = {};
    for (const subName of subjectNamesOrdered) {
      const bSub = baseEv?.subjectPcts.get(subName);
      const tSub = tgtEv?.subjectPcts.get(subName);
      const bPct = bSub?.pct ?? null;
      const tPct = tSub?.pct ?? null;
      subjectScores[subName] = {
        baselinePct: bPct,
        targetPct: tPct,
        delta:
          bPct !== null && tPct !== null && baselineExamId !== targetExamId
            ? round1(tPct - bPct)
            : null,
        targetObtained: tSub?.obtained ?? null,
        targetMax: tSub?.maxMarks ?? 100,
      };
    }

    let attentionReason: string | null = null;
    if (tgtEv && tgtEv.status === 'FAIL') {
      attentionReason =
        tgtEv.failedSubjectsCount > 0
          ? `${tgtEv.failedSubjectsCount} failed ${
              tgtEv.failedSubjectsCount === 1 ? 'subject' : 'subjects'
            }`
          : 'Below pass threshold';
    } else if (targetPct !== null && targetPct < 45) {
      attentionReason = 'Borderline score (< 45%)';
    } else if (delta !== null && delta <= -8) {
      attentionReason = `Sharp drop (${delta.toFixed(1)}%)`;
    }

    const needsAttention = Boolean(attentionReason);
    if (needsAttention) attentionCount += 1;

    return {
      studentId: stu.id,
      rollNo: stu.rollNo,
      name: stu.name,
      section: stu.section,
      baselinePct,
      targetPct,
      delta,
      targetGrade: tgtEv?.grade || '-',
      targetStatus: tgtEv?.status || 'INCOMPLETE',
      targetRank: targetRankMap.get(stu.id) ?? null,
      failedSubjectsCount: tgtEv?.failedSubjectsCount ?? 0,
      trajectory,
      needsAttention,
      attentionReason,
      subjectScores,
    };
  });

  const avgDelta =
    baselineTrajectory?.avgPct !== null &&
    baselineTrajectory?.avgPct !== undefined &&
    targetTrajectory?.avgPct !== null &&
    targetTrajectory?.avgPct !== undefined &&
    baselineExamId !== targetExamId
      ? round1(targetTrajectory.avgPct - baselineTrajectory.avgPct)
      : null;

  return {
    orderedExamIds,
    examTrajectories,
    recommendedBaselineExamId,
    recommendedTargetExamId,
    baselineExamId,
    targetExamId,
    studentCount: students.length,
    gradedInTarget,
    targetAvgPct: targetTrajectory?.avgPct ?? null,
    baselineAvgPct: baselineTrajectory?.avgPct ?? null,
    avgDelta,
    targetPassRate: targetTrajectory?.passRate ?? null,
    targetPassCount: targetTrajectory?.passCount ?? 0,
    improvedCount,
    declinedCount,
    steadyCount,
    attentionCount,
    subjectComparisons,
    gradeDistribution,
    studentRows,
    availableSubjects: subjectNamesOrdered,
  };
}
