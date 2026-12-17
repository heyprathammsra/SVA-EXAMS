import type { PersistedErpState } from '../erp-persistence';
import { resolveLiveExamId } from '../erp-persistence';
import {
  getEffectiveExamConfigForClass,
  isPtExam,
  type SaCoScholasticIndicatorKey,
  type StudentReportRow,
} from '../report-card-types';
import { ALL_SA_PAGE3_ITEMS } from '../sa-coscholastic-presets';
import {
  getAllowedCoScholasticKeysForUser,
  isCoScholasticSpecialist,
  normalizeTeacherProfile,
  subjectsMatch,
  type TeacherProfile,
  type TeacherType,
} from '../teacher-permissions';

export interface TeacherAssignmentProgress {
  section: string;
  gradeLabel: string;
  subject: string;
  filledCells: number;
  totalCells: number;
  completionPercent: number;
}

export interface TeacherSubmissionSummary {
  teacherId: string;
  name: string;
  username: string;
  primarySubject: string;
  classTeacherOf: string | null;
  assignedPairsCount: number;
  filledMarkCells: number;
  totalMarkCells: number;
  completionPercent: number;
  pendingRemarksCount: number;
  pendingPairs: TeacherAssignmentProgress[];
  assignments: TeacherAssignmentProgress[];
}

export interface TeacherProgressReport {
  examId: string;
  examTitle: string;
  availableExams: Array<{ id: string; title: string; isLive: boolean }>;
  totalTeachers: number;
  completedTeachersCount: number;
  overallCompletionPercent: number;
  teachers: TeacherSubmissionSummary[];
  computedAt: number;
}

function isFilledMark(val: unknown): boolean {
  if (val === 'AB') return true;
  return typeof val === 'number' && Number.isFinite(val);
}

/**
 * Computes exact per-teacher marks-entry and class-teacher remark completion for an exam
 * by intersecting each teacher's SQLite class-subject assignments with the live roster & marks store.
 */
export function computeTeacherProgressReport(params: {
  state: PersistedErpState | null;
  teachers: Array<{
    id: string;
    name: string;
    username: string;
    teacherType?: TeacherType;
    allowedCoScholasticKeys?: SaCoScholasticIndicatorKey[];
    assignedSubject: string;
    assignedClasses: string[];
    classTeacherOf: string | null;
    assignments?: Array<{ section: string; subject: string }>;
  }>;
  examId?: string | null;
  nowMs?: number;
}): TeacherProgressReport {
  const { state, teachers, examId: requestedExamId, nowMs = Date.now() } = params;

  const examConfigs = state?.examConfigs || {};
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

  const baseConfig = targetExamId ? examConfigs[targetExamId] : undefined;
  const students = Array.isArray(state?.students) ? state!.students : [];
  const classes = Array.isArray(state?.classes) ? state!.classes : [];
  const marksForExam = (targetExamId && state?.examMarksStore?.[targetExamId]) || {};
  const remarksForExam = (targetExamId && state?.examRemarksStore?.[targetExamId]) || {};

  const gradeLabelBySec = new Map<string, string>();
  for (const c of classes) {
    const sec = (c.section || '').trim();
    if (!sec) continue;
    gradeLabelBySec.set(sec.toLowerCase(), c.grade ? `${c.grade} · ${sec}` : sec);
  }

  const studentsBySec = new Map<string, StudentReportRow[]>();
  for (const stu of students) {
    const key = (stu.section || '').trim().toLowerCase();
    const list = studentsBySec.get(key) || [];
    list.push(stu);
    studentsBySec.set(key, list);
  }

  let totalAllCells = 0;
  let filledAllCells = 0;
  let completedTeachersCount = 0;

  const itemLabelByKey = new Map<SaCoScholasticIndicatorKey, string>(
    ALL_SA_PAGE3_ITEMS.map((item) => [item.key, item.sno ? `${item.sno} ${item.label}` : item.label])
  );
  const isTargetExamPt = targetExamId ? isPtExam(baseConfig?.code || targetExamId) : false;

  const teacherSummaries: TeacherSubmissionSummary[] = teachers.map((raw) => {
    const profile: TeacherProfile = normalizeTeacherProfile(raw);

    if (isCoScholasticSpecialist(profile)) {
      const allowedKeys = getAllowedCoScholasticKeysForUser('teacher', profile);
      let teacherFilled = 0;
      let teacherTotal = 0;
      const assignments: TeacherAssignmentProgress[] = [];

      if (!isTargetExamPt && allowedKeys.length > 0 && students.length > 0) {
        for (const key of allowedKeys) {
          let filled = 0;
          for (const stu of students) {
            const val = stu.coScholastic?.[key];
            if (typeof val === 'string' && val.trim().length > 0) {
              filled += 1;
            }
          }
          const total = students.length;
          teacherFilled += filled;
          teacherTotal += total;
          assignments.push({
            section: 'All Classes',
            gradeLabel: 'All Classes',
            subject: `Page 3 · ${itemLabelByKey.get(key) || key}`,
            filledCells: filled,
            totalCells: total,
            completionPercent: total > 0 ? Math.round((filled / total) * 100) : 100,
          });
        }
      }

      totalAllCells += teacherTotal;
      filledAllCells += teacherFilled;
      const completionPercent =
        teacherTotal > 0 ? Math.round((teacherFilled / teacherTotal) * 100) : 100;
      if (teacherTotal > 0 && completionPercent === 100) {
        completedTeachersCount += 1;
      }

      return {
        teacherId: profile.id,
        name: profile.name,
        username: profile.username,
        primarySubject: `${profile.assignedSubject} (${allowedKeys.length} Page 3 ${
          allowedKeys.length === 1 ? 'item' : 'items'
        })`,
        classTeacherOf: null,
        assignedPairsCount: allowedKeys.length,
        filledMarkCells: teacherFilled,
        totalMarkCells: teacherTotal,
        completionPercent,
        pendingRemarksCount: 0,
        pendingPairs: assignments.filter((a) => a.filledCells < a.totalCells),
        assignments,
      };
    }

    const seenPair = new Set<string>();
    const pairs: Array<{ section: string; subject: string }> = [];

    for (const a of profile.assignments || []) {
      const key = `${a.section.trim().toLowerCase()}::${a.subject.trim().toLowerCase()}`;
      if (!seenPair.has(key)) {
        seenPair.add(key);
        pairs.push({ section: a.section.trim(), subject: a.subject.trim() });
      }
    }

    let teacherFilled = 0;
    let teacherTotal = 0;
    const assignments: TeacherAssignmentProgress[] = [];

    for (const pair of pairs) {
      const secKey = pair.section.toLowerCase();
      const roster = studentsBySec.get(secKey) || [];
      if (roster.length === 0) {
        assignments.push({
          section: pair.section,
          gradeLabel: gradeLabelBySec.get(secKey) || pair.section,
          subject: pair.subject,
          filledCells: 0,
          totalCells: 0,
          completionPercent: 100,
        });
        continue;
      }

      // Resolve canonical subject name in the exam config if present
      let canonicalSubject = pair.subject;
      if (baseConfig) {
        const eff = getEffectiveExamConfigForClass(baseConfig, pair.section, classes);
        const found = (eff?.subjects || []).find((s) => subjectsMatch(s.name, pair.subject));
        if (found?.name) canonicalSubject = found.name;
      }

      let filled = 0;
      for (const stu of roster) {
        const examMarkObj = marksForExam[stu.id];
        const rawVal =
          examMarkObj && canonicalSubject in examMarkObj
            ? examMarkObj[canonicalSubject]
            : targetExamId === state?.selectedExam
              ? stu.marks?.[canonicalSubject]
              : null;
        if (isFilledMark(rawVal)) {
          filled += 1;
        }
      }

      const total = roster.length;
      teacherFilled += filled;
      teacherTotal += total;

      assignments.push({
        section: pair.section,
        gradeLabel: gradeLabelBySec.get(secKey) || pair.section,
        subject: canonicalSubject,
        filledCells: filled,
        totalCells: total,
        completionPercent: total > 0 ? Math.round((filled / total) * 100) : 100,
      });
    }

    let pendingRemarksCount = 0;
    if (profile.classTeacherOf) {
      const ctRoster = studentsBySec.get(profile.classTeacherOf.trim().toLowerCase()) || [];
      for (const stu of ctRoster) {
        const rem =
          remarksForExam[stu.id]?.customRemarks ??
          (targetExamId === state?.selectedExam ? stu.customRemarks : '') ??
          '';
        if (!rem.trim()) pendingRemarksCount += 1;
      }
    }

    totalAllCells += teacherTotal;
    filledAllCells += teacherFilled;
    const completionPercent =
      teacherTotal > 0 ? Math.round((teacherFilled / teacherTotal) * 100) : 100;
    if (teacherTotal > 0 && completionPercent === 100) {
      completedTeachersCount += 1;
    }

    return {
      teacherId: profile.id,
      name: profile.name,
      username: profile.username,
      primarySubject: profile.assignedSubject,
      classTeacherOf: profile.classTeacherOf,
      assignedPairsCount: pairs.length,
      filledMarkCells: teacherFilled,
      totalMarkCells: teacherTotal,
      completionPercent,
      pendingRemarksCount,
      pendingPairs: assignments.filter((a) => a.filledCells < a.totalCells),
      assignments,
    };
  });

  // Sort by lowest completion first so admins immediately spot pending submissions
  teacherSummaries.sort((a, b) => a.completionPercent - b.completionPercent || a.name.localeCompare(b.name));

  return {
    examId: targetExamId,
    examTitle: baseConfig?.name || baseConfig?.code || targetExamId || 'No Exam Configured',
    availableExams,
    totalTeachers: teacherSummaries.length,
    completedTeachersCount,
    overallCompletionPercent:
      totalAllCells > 0 ? Math.round((filledAllCells / totalAllCells) * 100) : 100,
    teachers: teacherSummaries,
    computedAt: nowMs,
  };
}
