import { createHmac, timingSafeEqual } from 'node:crypto';
import { UserRole } from './auth';
import {
  ExamRemarksStore,
  PersistedErpState,
  resolveLiveExamId,
} from './erp-persistence';
import {
  ExamTemplateAssignmentMap,
  ReportCardTemplateConfig,
  sanitizeReportCardTemplate,
} from './report-card-template';
import {
  ClassDefinition,
  ExamConfig,
  getEffectiveExamConfigForClass,
  isPtExam,
  StudentReportRow,
  SubjectBreakdown,
} from './report-card-types';
import {
  canUserEditExam,
  canUserEditSubjectInClass,
  isClassTeacherForSection,
  resolveLiveCoScholasticExamIds,
  TeacherProfile,
} from './teacher-permissions';

function sanitizeText(value: unknown, maxLen = 300): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/[<>]/g, '')
    .slice(0, maxLen);
}

function resolveSubjectMaxMarks(
  examConfigs: Record<string, ExamConfig>,
  examId: string,
  section: string,
  subjectName: string,
  classRegistry?: ClassDefinition[]
): number {
  const cfg = examConfigs[examId];
  const defaultMax = isPtExam(cfg?.code || examId) ? 25 : 100;
  if (!cfg) return defaultMax;
  const effective = getEffectiveExamConfigForClass(cfg, section, classRegistry);
  const sub = effective.subjects.find(
    (s) => s.name.trim().toLowerCase() === subjectName.trim().toLowerCase()
  );
  return sub?.maxMarks && Number.isFinite(sub.maxMarks) && sub.maxMarks > 0
    ? sub.maxMarks
    : defaultMax;
}

export function sanitizeMarkValue(
  raw: unknown,
  maxMarks: number
): number | 'AB' | null {
  if (raw === null || raw === undefined || raw === '') {
    return null;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim().toUpperCase();
    if (trimmed === 'AB') return 'AB';
    if (trimmed === '') return null;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) return null;
    return Math.min(maxMarks, Math.max(0, Math.round(parsed * 100) / 100));
  }
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return null;
    return Math.min(maxMarks, Math.max(0, Math.round(raw * 100) / 100));
  }
  return null;
}

function sanitizeBreakdown(
  rawBd: SubjectBreakdown | undefined,
  maxMarks: number
): SubjectBreakdown | undefined {
  if (!rawBd || typeof rawBd !== 'object') return undefined;
  const cleaned: SubjectBreakdown = {};
  for (const [key, val] of Object.entries(rawBd)) {
    if (val === 'AB') {
      cleaned[key] = 'AB';
    } else if (typeof val === 'number' && Number.isFinite(val)) {
      cleaned[key] = Math.min(maxMarks, Math.max(0, Math.round(val * 100) / 100));
    } else if (val === null) {
      cleaned[key] = null;
    }
  }
  return cleaned;
}

export interface SanitizeErpStateOptions {
  writeScope?: {
    preserveUntouchedExams: boolean;
    dirtyExamSet: Set<string>;
  };
}

/**
 * Enforces role-based permissions, Admin-selected Live Exam locks, class-subject teacher mappings,
 * Class Teacher view-only rules, and strict mark bounds on incoming ERP state payloads so that
 * tampered client requests cannot inflate marks, alter archived exams, or modify unmapped subjects/classes.
 */
export function sanitizeAndValidateErpState(
  incoming: PersistedErpState,
  existingServerState: PersistedErpState | null,
  role: UserRole,
  nowMs: number = Date.now(),
  teacherProfile?: TeacherProfile | null,
  options?: SanitizeErpStateOptions
): PersistedErpState {
  const isTeacher = role === 'teacher';
  const enforceTeacherScope = isTeacher && Boolean(teacherProfile) && Boolean(existingServerState);
  const canTeacherManageRosterInSection = (sec: string): boolean =>
    enforceTeacherScope && isClassTeacherForSection(sec, 'teacher', teacherProfile);
  const dirtyExamSet = options?.writeScope?.dirtyExamSet ?? new Set<string>();
  const preserveUntouchedExams = Boolean(
    options?.writeScope?.preserveUntouchedExams && existingServerState
  );
  const isExamDirtyInScope = (examId: string): boolean =>
    !preserveUntouchedExams || dirtyExamSet.has(examId);

  // Teachers cannot alter exam configurations or class definitions if server state exists
  const authoritativeExamConfigs: Record<string, ExamConfig> =
    isTeacher && existingServerState?.examConfigs
      ? existingServerState.examConfigs
      : incoming.examConfigs;

  const authoritativeClasses =
    isTeacher && existingServerState?.classes && existingServerState.classes.length > 0
      ? existingServerState.classes
      : incoming.classes;

  // The exam that incoming.students[].marks and incoming.students[].breakdowns belong to
  const incomingExamId =
    typeof incoming.selectedExam === 'string' && authoritativeExamConfigs[incoming.selectedExam]
      ? incoming.selectedExam
      : Object.keys(authoritativeExamConfigs)[0] || 'SA-1';

  // Preserve Admin's active exam and class on the server when a teacher saves marks in any exam/class
  const serverExamId =
    enforceTeacherScope &&
    existingServerState?.selectedExam &&
    authoritativeExamConfigs[existingServerState.selectedExam]
      ? existingServerState.selectedExam
      : incomingExamId;

  // Teachers can NEVER change liveExamId; Admin can update it to any valid configured exam
  const existingExplicitLiveExam =
    typeof existingServerState?.liveExamId === 'string' &&
    existingServerState.liveExamId.trim().length > 0
      ? existingServerState.liveExamId.trim()
      : undefined;

  const authoritativeLiveExamId = isTeacher && existingServerState
    ? resolveLiveExamId({
        liveExamId: existingExplicitLiveExam,
        selectedExam: serverExamId,
        examConfigs: authoritativeExamConfigs,
      })
    : resolveLiveExamId({
        liveExamId: incoming.liveExamId || existingExplicitLiveExam,
        selectedExam: serverExamId,
        examConfigs: authoritativeExamConfigs,
      });

  const existingExplicitCoExams = Array.isArray(existingServerState?.liveCoScholasticExamIds)
    ? existingServerState.liveCoScholasticExamIds
    : undefined;
  const incomingCoExams = Array.isArray(incoming.liveCoScholasticExamIds)
    ? incoming.liveCoScholasticExamIds
    : undefined;
  const authoritativeLiveCoScholasticExamIds = isTeacher && existingServerState
    ? existingExplicitCoExams
    : incomingCoExams !== undefined
      ? resolveLiveCoScholasticExamIds({
          liveCoScholasticExamIds: incomingCoExams,
          liveExamId: authoritativeLiveExamId,
          examConfigs: authoritativeExamConfigs,
        })
      : existingExplicitCoExams;

  // Enforce the live exam lock whenever server state exists (even for legacy states where liveExamId resolves from selectedExam)
  const canEditExam = (examId: string): boolean => {
    if (!isTeacher) return true;
    if (!existingServerState) return true;
    return canUserEditExam(examId, authoritativeLiveExamId, 'teacher');
  };

  const serverSelectedClass =
    enforceTeacherScope && existingServerState?.selectedClass
      ? sanitizeText(existingServerState.selectedClass, 60)
      : sanitizeText(incoming.selectedClass || 'Diamond', 60);

  // Map existing students by ID so teachers cannot delete the roster or spoof student identities
  const existingStudentsById = new Map<string, StudentReportRow>();
  if (existingServerState?.students) {
    for (const st of existingServerState.students) {
      if (st && typeof st.id === 'string') {
        existingStudentsById.set(st.id, st);
      }
    }
  }

  const sourceStudents: StudentReportRow[] = Array.isArray(incoming.students)
    ? incoming.students
    : [];

  // Build student section map for mark bound validation
  const studentSectionMap = new Map<string, string>();
  for (const st of sourceStudents) {
    if (st && typeof st === 'object' && typeof st.id === 'string') {
      const existingStu = existingStudentsById.get(st.id);
      const sec =
        isTeacher && existingStu ? existingStu.section : sanitizeText(st.section, 60);
      studentSectionMap.set(sanitizeText(st.id, 80), sec);
    }
  }
  if (isTeacher && existingServerState?.students) {
    for (const existingStu of existingServerState.students) {
      if (!studentSectionMap.has(existingStu.id)) {
        studentSectionMap.set(existingStu.id, existingStu.section);
      }
    }
  }

  // 1. Sanitize examMarksStore across all exams first
  const cleanExamMarksStore: PersistedErpState['examMarksStore'] = {};
  if (existingServerState && (isTeacher || preserveUntouchedExams)) {
    if (existingServerState.examMarksStore) {
      for (const [exId, byStu] of Object.entries(existingServerState.examMarksStore)) {
        if (!isTeacher && (!authoritativeExamConfigs[exId] || isExamDirtyInScope(exId))) {
          continue;
        }
        cleanExamMarksStore[exId] = {};
        for (const [stuId, marks] of Object.entries(byStu || {})) {
          cleanExamMarksStore[exId][stuId] = { ...marks };
        }
      }
    }
    // Also ensure existingServerState.selectedExam marks from existingServerState.students are seeded
    const prevServerExam = existingServerState.selectedExam;
    if (
      prevServerExam &&
      Array.isArray(existingServerState.students) &&
      (isTeacher ||
        (Boolean(authoritativeExamConfigs[prevServerExam]) && !isExamDirtyInScope(prevServerExam)))
    ) {
      if (!cleanExamMarksStore[prevServerExam]) cleanExamMarksStore[prevServerExam] = {};
      for (const existingStu of existingServerState.students) {
        if (!existingStu?.id) continue;
        cleanExamMarksStore[prevServerExam][existingStu.id] = {
          ...(existingStu.marks || {}),
          ...(cleanExamMarksStore[prevServerExam][existingStu.id] || {}),
        };
      }
    }
  }

  if (incoming.examMarksStore && typeof incoming.examMarksStore === 'object') {
    for (const [examId, byStudent] of Object.entries(incoming.examMarksStore)) {
      if (!byStudent || typeof byStudent !== 'object') continue;
      if (!canEditExam(examId) || !isExamDirtyInScope(examId)) continue;
      if (!cleanExamMarksStore[examId]) cleanExamMarksStore[examId] = {};
      for (const [studentId, subjectMarks] of Object.entries(byStudent)) {
        if (!subjectMarks || typeof subjectMarks !== 'object') continue;
        const cleanStuId = sanitizeText(studentId, 80);
        const section = studentSectionMap.get(cleanStuId) || 'Diamond';
        if (!cleanExamMarksStore[examId][cleanStuId]) {
          cleanExamMarksStore[examId][cleanStuId] = {};
        }
        for (const [subName, markVal] of Object.entries(subjectMarks)) {
          const cleanSub = sanitizeText(subName, 60);
          if (
            enforceTeacherScope &&
            !canUserEditSubjectInClass(section, cleanSub, 'teacher', teacherProfile)
          ) {
            continue;
          }
          const maxMarks = resolveSubjectMaxMarks(
            authoritativeExamConfigs,
            examId,
            section,
            cleanSub,
            authoritativeClasses
          );
          cleanExamMarksStore[examId][cleanStuId][cleanSub] =
            sanitizeMarkValue(markVal, maxMarks);
        }
      }
    }
  }

  // 2. Sanitize examBreakdownsStore across all exams
  const cleanExamBreakdownsStore: PersistedErpState['examBreakdownsStore'] = {};
  if (existingServerState && (isTeacher || preserveUntouchedExams)) {
    if (existingServerState.examBreakdownsStore) {
      for (const [exId, byStu] of Object.entries(existingServerState.examBreakdownsStore)) {
        if (!isTeacher && (!authoritativeExamConfigs[exId] || isExamDirtyInScope(exId))) {
          continue;
        }
        cleanExamBreakdownsStore[exId] = {};
        for (const [stuId, bds] of Object.entries(byStu || {})) {
          cleanExamBreakdownsStore[exId][stuId] = { ...bds };
        }
      }
    }
    const prevServerExam = existingServerState.selectedExam;
    if (
      prevServerExam &&
      Array.isArray(existingServerState.students) &&
      (isTeacher ||
        (Boolean(authoritativeExamConfigs[prevServerExam]) && !isExamDirtyInScope(prevServerExam)))
    ) {
      if (!cleanExamBreakdownsStore[prevServerExam]) {
        cleanExamBreakdownsStore[prevServerExam] = {};
      }
      for (const existingStu of existingServerState.students) {
        if (!existingStu?.id || !existingStu.breakdowns) continue;
        cleanExamBreakdownsStore[prevServerExam][existingStu.id] = {
          ...(cleanExamBreakdownsStore[prevServerExam][existingStu.id] || {}),
          ...existingStu.breakdowns,
        };
      }
    }
  }

  if (incoming.examBreakdownsStore && typeof incoming.examBreakdownsStore === 'object') {
    for (const [examId, byStudent] of Object.entries(incoming.examBreakdownsStore)) {
      if (!byStudent || typeof byStudent !== 'object') continue;
      if (!canEditExam(examId) || !isExamDirtyInScope(examId)) continue;
      if (!cleanExamBreakdownsStore[examId]) cleanExamBreakdownsStore[examId] = {};
      for (const [studentId, subjectBds] of Object.entries(byStudent)) {
        if (!subjectBds || typeof subjectBds !== 'object') continue;
        const cleanStuId = sanitizeText(studentId, 80);
        const section = studentSectionMap.get(cleanStuId) || 'Diamond';
        if (!cleanExamBreakdownsStore[examId][cleanStuId]) {
          cleanExamBreakdownsStore[examId][cleanStuId] = {};
        }
        // Remove any existing breakdown that the user is authorized to edit if it was omitted or its mark was cleared
        for (const existingSub of Object.keys(cleanExamBreakdownsStore[examId][cleanStuId])) {
          if (
            enforceTeacherScope &&
            !canUserEditSubjectInClass(section, existingSub, 'teacher', teacherProfile)
          ) {
            continue;
          }
          if (
            !(existingSub in subjectBds) ||
            cleanExamMarksStore[examId]?.[cleanStuId]?.[existingSub] === null
          ) {
            delete cleanExamBreakdownsStore[examId][cleanStuId][existingSub];
          }
        }
        for (const [subName, bd] of Object.entries(subjectBds)) {
          const cleanSub = sanitizeText(subName, 60);
          if (
            enforceTeacherScope &&
            !canUserEditSubjectInClass(section, cleanSub, 'teacher', teacherProfile)
          ) {
            continue;
          }
          if (cleanExamMarksStore[examId]?.[cleanStuId]?.[cleanSub] === null) {
            delete cleanExamBreakdownsStore[examId][cleanStuId][cleanSub];
            continue;
          }
          const maxMarks = resolveSubjectMaxMarks(
            authoritativeExamConfigs,
            examId,
            section,
            cleanSub,
            authoritativeClasses
          );
          const cleanedBd = sanitizeBreakdown(bd, maxMarks);
          if (cleanedBd) {
            cleanExamBreakdownsStore[examId][cleanStuId][cleanSub] = cleanedBd;
          } else {
            delete cleanExamBreakdownsStore[examId][cleanStuId][cleanSub];
          }
        }
      }
    }
  }

  // 2b. Sanitize examRemarksStore across all exams (isolated per exam, locked for non-live exams for teachers)
  const cleanExamRemarksStore: ExamRemarksStore = {};
  if (existingServerState && (isTeacher || preserveUntouchedExams)) {
    if (existingServerState.examRemarksStore) {
      for (const [exId, byStu] of Object.entries(existingServerState.examRemarksStore)) {
        if (!isTeacher && (!authoritativeExamConfigs[exId] || isExamDirtyInScope(exId))) {
          continue;
        }
        cleanExamRemarksStore[exId] = {};
        for (const [stuId, remObj] of Object.entries(byStu || {})) {
          cleanExamRemarksStore[exId][stuId] = {
            customRemarks: remObj?.customRemarks,
            subjectRemarks: remObj?.subjectRemarks ? { ...remObj.subjectRemarks } : {},
          };
        }
      }
    }
    const prevServerExam = existingServerState.selectedExam;
    if (
      prevServerExam &&
      Array.isArray(existingServerState.students) &&
      (isTeacher ||
        (Boolean(authoritativeExamConfigs[prevServerExam]) && !isExamDirtyInScope(prevServerExam)))
    ) {
      if (!cleanExamRemarksStore[prevServerExam]) {
        cleanExamRemarksStore[prevServerExam] = {};
      }
      for (const existingStu of existingServerState.students) {
        if (!existingStu?.id) continue;
        const existingEntry = cleanExamRemarksStore[prevServerExam][existingStu.id];
        cleanExamRemarksStore[prevServerExam][existingStu.id] = {
          customRemarks:
            existingEntry?.customRemarks !== undefined
              ? existingEntry.customRemarks
              : existingStu.customRemarks,
          subjectRemarks: {
            ...(existingEntry?.subjectRemarks || {}),
            ...(existingStu.subjectRemarks || {}),
          },
        };
      }
    }
  }

  if (incoming.examRemarksStore && typeof incoming.examRemarksStore === 'object') {
    for (const [examId, byStudent] of Object.entries(incoming.examRemarksStore)) {
      if (!byStudent || typeof byStudent !== 'object') continue;
      if (!canEditExam(examId) || !isExamDirtyInScope(examId)) continue;
      if (!cleanExamRemarksStore[examId]) cleanExamRemarksStore[examId] = {};
      for (const [studentId, remObj] of Object.entries(byStudent)) {
        if (!remObj || typeof remObj !== 'object') continue;
        const cleanStuId = sanitizeText(studentId, 80);
        const section = studentSectionMap.get(cleanStuId) || 'Diamond';
        const existingEntry = cleanExamRemarksStore[examId][cleanStuId];
        const nextSubRemarks: Record<string, string> =
          isTeacher && existingEntry?.subjectRemarks
            ? { ...existingEntry.subjectRemarks }
            : {};

        if (remObj.subjectRemarks && typeof remObj.subjectRemarks === 'object') {
          for (const [subName, remVal] of Object.entries(remObj.subjectRemarks)) {
            const cleanSub = sanitizeText(subName, 60);
            if (
              enforceTeacherScope &&
              !canUserEditSubjectInClass(section, cleanSub, 'teacher', teacherProfile)
            ) {
              continue;
            }
            if (typeof remVal === 'string') {
              nextSubRemarks[cleanSub] = sanitizeText(remVal, 400);
            }
          }
        }

        const nextCustomRemarks =
          isTeacher
            ? existingEntry?.customRemarks
            : typeof remObj.customRemarks === 'string'
            ? sanitizeText(remObj.customRemarks, 500)
            : existingEntry?.customRemarks;

        cleanExamRemarksStore[examId][cleanStuId] = {
          customRemarks: nextCustomRemarks,
          subjectRemarks: nextSubRemarks,
        };
      }
    }
  }

  // 3. Merge incoming.students marks/breakdowns/remarks into stores for incomingExamId (only if authorized to edit incomingExamId)
  if (!cleanExamMarksStore[incomingExamId]) cleanExamMarksStore[incomingExamId] = {};
  if (!cleanExamBreakdownsStore[incomingExamId]) cleanExamBreakdownsStore[incomingExamId] = {};
  if (!cleanExamRemarksStore[incomingExamId]) cleanExamRemarksStore[incomingExamId] = {};

  if (canEditExam(incomingExamId) && isExamDirtyInScope(incomingExamId)) {
    for (const st of sourceStudents) {
      if (!st || typeof st !== 'object' || typeof st.id !== 'string') continue;
      const cleanStuId = sanitizeText(st.id, 80);
      const existingStu = existingStudentsById.get(st.id);
      if (enforceTeacherScope && !existingStu && !canTeacherManageRosterInSection(st.section || '')) {
        continue;
      }
      const section =
        isTeacher && existingStu ? existingStu.section : sanitizeText(st.section, 60);

      if (!cleanExamMarksStore[incomingExamId][cleanStuId]) {
        cleanExamMarksStore[incomingExamId][cleanStuId] = {};
      }
      if (st.marks && typeof st.marks === 'object') {
        for (const [subjectName, markVal] of Object.entries(st.marks)) {
          const cleanSub = sanitizeText(subjectName, 60);
          if (
            enforceTeacherScope &&
            !canUserEditSubjectInClass(section, cleanSub, 'teacher', teacherProfile)
          ) {
            continue;
          }
          const maxMarks = resolveSubjectMaxMarks(
            authoritativeExamConfigs,
            incomingExamId,
            section,
            cleanSub,
            authoritativeClasses
          );
          cleanExamMarksStore[incomingExamId][cleanStuId][cleanSub] = sanitizeMarkValue(
            markVal,
            maxMarks
          );
        }
      }

      if (!cleanExamBreakdownsStore[incomingExamId][cleanStuId]) {
        cleanExamBreakdownsStore[incomingExamId][cleanStuId] = {};
      }
      const incomingStuBds =
        st.breakdowns && typeof st.breakdowns === 'object' ? st.breakdowns : {};
      for (const existingSub of Object.keys(cleanExamBreakdownsStore[incomingExamId][cleanStuId])) {
        if (
          enforceTeacherScope &&
          !canUserEditSubjectInClass(section, existingSub, 'teacher', teacherProfile)
        ) {
          continue;
        }
        if (
          !(existingSub in incomingStuBds) ||
          cleanExamMarksStore[incomingExamId]?.[cleanStuId]?.[existingSub] === null
        ) {
          delete cleanExamBreakdownsStore[incomingExamId][cleanStuId][existingSub];
        }
      }
      if (st.breakdowns && typeof st.breakdowns === 'object') {
        for (const [subjectName, bd] of Object.entries(st.breakdowns)) {
          const cleanSub = sanitizeText(subjectName, 60);
          if (
            enforceTeacherScope &&
            !canUserEditSubjectInClass(section, cleanSub, 'teacher', teacherProfile)
          ) {
            continue;
          }
          if (cleanExamMarksStore[incomingExamId]?.[cleanStuId]?.[cleanSub] === null) {
            delete cleanExamBreakdownsStore[incomingExamId][cleanStuId][cleanSub];
            continue;
          }
          const maxMarks = resolveSubjectMaxMarks(
            authoritativeExamConfigs,
            incomingExamId,
            section,
            cleanSub,
            authoritativeClasses
          );
          const sanitizedBd = sanitizeBreakdown(bd, maxMarks);
          if (sanitizedBd) {
            cleanExamBreakdownsStore[incomingExamId][cleanStuId][cleanSub] = sanitizedBd;
          } else {
            delete cleanExamBreakdownsStore[incomingExamId][cleanStuId][cleanSub];
          }
        }
      }

      const existingRemEntry = cleanExamRemarksStore[incomingExamId][cleanStuId];
      const mergedSubRem: Record<string, string> =
        isTeacher && existingRemEntry?.subjectRemarks
          ? { ...existingRemEntry.subjectRemarks }
          : existingRemEntry?.subjectRemarks
          ? { ...existingRemEntry.subjectRemarks }
          : {};
      if (st.subjectRemarks && typeof st.subjectRemarks === 'object') {
        for (const [subName, rem] of Object.entries(st.subjectRemarks)) {
          const cleanSub = sanitizeText(subName, 60);
          if (
            enforceTeacherScope &&
            !canUserEditSubjectInClass(section, cleanSub, 'teacher', teacherProfile)
          ) {
            continue;
          }
          if (typeof rem === 'string') {
            mergedSubRem[cleanSub] = sanitizeText(rem, 400);
          }
        }
      }
      const mergedCustomRem =
        isTeacher
          ? existingRemEntry?.customRemarks
          : typeof st.customRemarks === 'string'
          ? sanitizeText(st.customRemarks, 500)
          : existingRemEntry?.customRemarks;

      cleanExamRemarksStore[incomingExamId][cleanStuId] = {
        customRemarks: mergedCustomRem,
        subjectRemarks: mergedSubRem,
      };
    }
  }

  // 4. Construct sanitizedStudents whose .marks, .breakdowns, and remarks correspond to serverExamId
  const canEditServerExam = canEditExam(serverExamId);
  const preserveServerExamOnStudents = !isExamDirtyInScope(serverExamId);
  const sanitizedStudents: StudentReportRow[] = sourceStudents
    .filter((st) => {
      if (!st || typeof st !== 'object' || typeof st.id !== 'string') return false;
      const existingStu = existingStudentsById.get(st.id);
      if (enforceTeacherScope && !existingStu && !canTeacherManageRosterInSection(st.section || '')) {
        return false;
      }
      return true;
    })
    .map((st) => {
      const cleanStuId = sanitizeText(st.id, 80);
      const existingStu = existingStudentsById.get(st.id);
      const lockIdentityToExisting =
        isTeacher && Boolean(existingStu) && !canTeacherManageRosterInSection(existingStu!.section);
      const section =
        isTeacher && existingStu ? existingStu.section : sanitizeText(st.section, 60);
      const name =
        lockIdentityToExisting ? existingStu!.name : sanitizeText(st.name, 120);
      const rollNo =
        lockIdentityToExisting ? existingStu!.rollNo : sanitizeText(st.rollNo, 20);

      let cleanMarks: Record<string, number | 'AB' | null>;
      let cleanBreakdowns: Record<string, SubjectBreakdown>;

      if (
        preserveServerExamOnStudents ||
        ((enforceTeacherScope || isTeacher) &&
          existingStu &&
          (incomingExamId !== serverExamId || !canEditServerExam))
      ) {
        // Preserve authoritative serverExamId marks & breakdowns on student rows when exam is untouched or locked
        cleanMarks = {
          ...(!isTeacher || existingStu ? existingStu?.marks || {} : {}),
          ...(cleanExamMarksStore[serverExamId]?.[cleanStuId] || {}),
        };
        cleanBreakdowns = {
          ...(!isTeacher || existingStu ? existingStu?.breakdowns || {} : {}),
          ...(cleanExamBreakdownsStore[serverExamId]?.[cleanStuId] || {}),
        };
      } else {
        cleanMarks =
          enforceTeacherScope && existingStu?.marks ? { ...existingStu.marks } : {};
        const storeMarksForActive = cleanExamMarksStore[serverExamId]?.[cleanStuId];
        if (storeMarksForActive) {
          Object.assign(cleanMarks, storeMarksForActive);
        }

        cleanBreakdowns =
          enforceTeacherScope && existingStu?.breakdowns
            ? { ...existingStu.breakdowns }
            : {};
        const incomingStuBds =
          st.breakdowns && typeof st.breakdowns === 'object' ? st.breakdowns : {};
        for (const existingSub of Object.keys(cleanBreakdowns)) {
          if (
            enforceTeacherScope &&
            !canUserEditSubjectInClass(section, existingSub, 'teacher', teacherProfile)
          ) {
            continue;
          }
          if (!(existingSub in incomingStuBds) || cleanMarks[existingSub] === null) {
            delete cleanBreakdowns[existingSub];
          }
        }
        if (st.breakdowns && typeof st.breakdowns === 'object') {
          for (const [subjectName, bd] of Object.entries(st.breakdowns)) {
            const cleanSub = sanitizeText(subjectName, 60);
            if (
              enforceTeacherScope &&
              !canUserEditSubjectInClass(section, cleanSub, 'teacher', teacherProfile)
            ) {
              continue;
            }
            if (cleanMarks[cleanSub] === null) {
              delete cleanBreakdowns[cleanSub];
              continue;
            }
            const maxMarks = resolveSubjectMaxMarks(
              authoritativeExamConfigs,
              serverExamId,
              section,
              cleanSub,
              authoritativeClasses
            );
            const sanitizedBd = sanitizeBreakdown(bd, maxMarks);
            if (sanitizedBd) {
              cleanBreakdowns[cleanSub] = sanitizedBd;
            } else {
              delete cleanBreakdowns[cleanSub];
            }
          }
        }
      }

      // Guarantee that any subject whose mark is null has no zombie breakdown on student row or active store
      for (const [subKey, markVal] of Object.entries(cleanMarks)) {
        if (markVal === null) {
          delete cleanBreakdowns[subKey];
          if (cleanExamBreakdownsStore[serverExamId]?.[cleanStuId]) {
            delete cleanExamBreakdownsStore[serverExamId][cleanStuId][subKey];
          }
        }
      }

      const storedServerRemarks = cleanExamRemarksStore[serverExamId]?.[cleanStuId];
      let cleanSubjectRemarks: Record<string, string>;
      if (
        preserveServerExamOnStudents ||
        (isTeacher && existingStu && (incomingExamId !== serverExamId || !canEditServerExam))
      ) {
        cleanSubjectRemarks = {
          ...(existingStu?.subjectRemarks || {}),
          ...(storedServerRemarks?.subjectRemarks || {}),
        };
      } else {
        cleanSubjectRemarks =
          enforceTeacherScope && existingStu?.subjectRemarks
            ? { ...existingStu.subjectRemarks }
            : {};

        if (st.subjectRemarks && typeof st.subjectRemarks === 'object') {
          for (const [subName, rem] of Object.entries(st.subjectRemarks)) {
            const cleanSub = sanitizeText(subName, 60);
            if (
              enforceTeacherScope &&
              !canUserEditSubjectInClass(section, cleanSub, 'teacher', teacherProfile)
            ) {
              continue;
            }
            if (typeof rem === 'string') {
              cleanSubjectRemarks[cleanSub] = sanitizeText(rem, 400);
            }
          }
        }
      }

      const resolvedCustomRemarks =
        preserveServerExamOnStudents
          ? storedServerRemarks?.customRemarks ?? existingStu?.customRemarks
          : (enforceTeacherScope || isTeacher) && existingStu
          ? existingStu.customRemarks
          : typeof st.customRemarks === 'string'
          ? sanitizeText(st.customRemarks, 500)
          : undefined;

      const existingRemarksProp = (existingStu as { remarks?: string } | undefined)?.remarks;
      const incomingRemarksProp = (st as { remarks?: string }).remarks;
      const resolvedRemarksProp =
        preserveServerExamOnStudents
          ? existingRemarksProp
          : (enforceTeacherScope || isTeacher) && existingStu
          ? existingRemarksProp
          : typeof incomingRemarksProp === 'string'
          ? sanitizeText(incomingRemarksProp, 500)
          : undefined;

      return {
        ...st,
        id: cleanStuId,
        rollNo,
        name,
        section,
        class: isTeacher && existingStu ? existingStu.class : sanitizeText(st.class, 20),
        dob: lockIdentityToExisting
          ? existingStu!.dob
          : st.dob
          ? sanitizeText(st.dob, 40)
          : undefined,
        fatherName: lockIdentityToExisting
          ? existingStu!.fatherName
          : st.fatherName
          ? sanitizeText(st.fatherName, 120)
          : undefined,
        motherName: lockIdentityToExisting
          ? existingStu!.motherName
          : st.motherName
          ? sanitizeText(st.motherName, 120)
          : undefined,
        house: lockIdentityToExisting
          ? existingStu!.house
          : st.house
          ? sanitizeText(st.house, 60)
          : undefined,
        height: lockIdentityToExisting
          ? existingStu!.height
          : st.height
          ? sanitizeText(st.height, 20)
          : undefined,
        weight: lockIdentityToExisting
          ? existingStu!.weight
          : st.weight
          ? sanitizeText(st.weight, 20)
          : undefined,
        attendance: lockIdentityToExisting
          ? existingStu!.attendance
          : st.attendance
          ? sanitizeText(st.attendance, 30)
          : undefined,
        photoUrl: lockIdentityToExisting
          ? existingStu!.photoUrl
          : typeof st.photoUrl === 'string' &&
            (/^\/api\/assets\/[a-zA-Z0-9_-]{8,64}$/.test(st.photoUrl) ||
              (st.photoUrl.startsWith('data:image/') && st.photoUrl.length <= 200000))
          ? st.photoUrl
          : undefined,
        coScholastic: lockIdentityToExisting
          ? existingStu!.coScholastic
          : st.coScholastic && typeof st.coScholastic === 'object'
          ? {
              workEd: st.coScholastic.workEd ? sanitizeText(st.coScholastic.workEd, 40) : undefined,
              artEd: st.coScholastic.artEd ? sanitizeText(st.coScholastic.artEd, 40) : undefined,
              healthPe: st.coScholastic.healthPe ? sanitizeText(st.coScholastic.healthPe, 40) : undefined,
              discipline: st.coScholastic.discipline ? sanitizeText(st.coScholastic.discipline, 40) : undefined,
              thinkingSkills: st.coScholastic.thinkingSkills ? sanitizeText(st.coScholastic.thinkingSkills, 240) : undefined,
              socialSkills: st.coScholastic.socialSkills ? sanitizeText(st.coScholastic.socialSkills, 240) : undefined,
              emotionalSkills: st.coScholastic.emotionalSkills ? sanitizeText(st.coScholastic.emotionalSkills, 240) : undefined,
              attitudeTeachers: st.coScholastic.attitudeTeachers ? sanitizeText(st.coScholastic.attitudeTeachers, 240) : undefined,
              attitudeSchoolMates: st.coScholastic.attitudeSchoolMates ? sanitizeText(st.coScholastic.attitudeSchoolMates, 240) : undefined,
              attitudeSchoolProgrammes: st.coScholastic.attitudeSchoolProgrammes ? sanitizeText(st.coScholastic.attitudeSchoolProgrammes, 240) : undefined,
              attitudeEnvironment: st.coScholastic.attitudeEnvironment ? sanitizeText(st.coScholastic.attitudeEnvironment, 240) : undefined,
              valueSystem: st.coScholastic.valueSystem ? sanitizeText(st.coScholastic.valueSystem, 240) : undefined,
              workEdIndicator: st.coScholastic.workEdIndicator ? sanitizeText(st.coScholastic.workEdIndicator, 240) : undefined,
              artEdIndicator: st.coScholastic.artEdIndicator ? sanitizeText(st.coScholastic.artEdIndicator, 240) : undefined,
              literaryCreativeSkills: st.coScholastic.literaryCreativeSkills ? sanitizeText(st.coScholastic.literaryCreativeSkills, 240) : undefined,
              scientificSkills: st.coScholastic.scientificSkills ? sanitizeText(st.coScholastic.scientificSkills, 240) : undefined,
              aestheticPerformingArts: st.coScholastic.aestheticPerformingArts ? sanitizeText(st.coScholastic.aestheticPerformingArts, 240) : undefined,
              sports: st.coScholastic.sports ? sanitizeText(st.coScholastic.sports, 240) : undefined,
              yoga: st.coScholastic.yoga ? sanitizeText(st.coScholastic.yoga, 240) : undefined,
            }
          : undefined,
        customRemarks: resolvedCustomRemarks,
        ...(resolvedRemarksProp !== undefined ? { remarks: resolvedRemarksProp } : {}),
        marks: cleanMarks,
        breakdowns: cleanBreakdowns,
        subjectRemarks: cleanSubjectRemarks,
      };
    });

  // If a teacher request omitted existing students (e.g. attempted roster wipe), restore missing students
  // except within the Class Teacher's own authorized section
  if (isTeacher && existingServerState?.students) {
    const presentIds = new Set(sanitizedStudents.map((s) => s.id));
    for (const existingStu of existingServerState.students) {
      if (!presentIds.has(existingStu.id)) {
        if (canTeacherManageRosterInSection(existingStu.section)) {
          continue;
        }
        const restoredMarks = {
          ...(existingStu.marks || {}),
          ...(cleanExamMarksStore[serverExamId]?.[existingStu.id] || {}),
        };
        const restoredBds = {
          ...(existingStu.breakdowns || {}),
          ...(cleanExamBreakdownsStore[serverExamId]?.[existingStu.id] || {}),
        };
        const restoredSubRem = {
          ...(existingStu.subjectRemarks || {}),
          ...(cleanExamRemarksStore[serverExamId]?.[existingStu.id]?.subjectRemarks || {}),
        };
        sanitizedStudents.push({
          ...existingStu,
          marks: restoredMarks,
          breakdowns: restoredBds,
          subjectRemarks: restoredSubRem,
        });
      }
    }
  }

  let authoritativeReportCardTemplates: ReportCardTemplateConfig[] | undefined =
    existingServerState?.reportCardTemplates;
  if (!isTeacher && Array.isArray(incoming.reportCardTemplates)) {
    const cleaned = incoming.reportCardTemplates
      .slice(0, 25)
      .map((item) => sanitizeReportCardTemplate(item))
      .filter((item): item is ReportCardTemplateConfig => Boolean(item));
    authoritativeReportCardTemplates = cleaned;
  }

  let authoritativeExamTemplateAssignments: ExamTemplateAssignmentMap | undefined =
    existingServerState?.examTemplateAssignments;
  if (
    !isTeacher &&
    incoming.examTemplateAssignments &&
    typeof incoming.examTemplateAssignments === 'object' &&
    !Array.isArray(incoming.examTemplateAssignments)
  ) {
    const cleaned: ExamTemplateAssignmentMap = {};
    Object.entries(incoming.examTemplateAssignments).forEach(([k, v]) => {
      if (typeof k === 'string' && typeof v === 'string' && k.trim() && v.trim()) {
        cleaned[sanitizeText(k.trim(), 60)] = sanitizeText(v.trim(), 80);
      }
    });
    authoritativeExamTemplateAssignments = cleaned;
  }

  return {
    version: 1,
    initialized: true,
    updatedAt: nowMs,
    selectedClass: serverSelectedClass,
    selectedExam: serverExamId,
    liveExamId: authoritativeLiveExamId,
    ...(Array.isArray(authoritativeLiveCoScholasticExamIds)
      ? { liveCoScholasticExamIds: authoritativeLiveCoScholasticExamIds }
      : {}),
    classes: authoritativeClasses,
    examConfigs: authoritativeExamConfigs,
    students: sanitizedStudents,
    examMarksStore: cleanExamMarksStore,
    examBreakdownsStore: cleanExamBreakdownsStore,
    examRemarksStore: cleanExamRemarksStore,
    ...(authoritativeReportCardTemplates !== undefined
      ? { reportCardTemplates: authoritativeReportCardTemplates }
      : {}),
    ...(authoritativeExamTemplateAssignments !== undefined
      ? { examTemplateAssignments: authoritativeExamTemplateAssignments }
      : {}),
  };
}

export function computeStateHmac(state: PersistedErpState, secret: string): string {
  const canonical = JSON.stringify({
    version: state.version,
    updatedAt: state.updatedAt,
    liveExamId: state.liveExamId,
    classes: state.classes,
    examConfigs: state.examConfigs,
    students: state.students,
    examMarksStore: state.examMarksStore,
  });
  return createHmac('sha256', secret).update(canonical).digest('hex');
}

export function verifyStateHmac(
  state: PersistedErpState,
  signature: string | undefined,
  secret: string
): boolean {
  if (typeof signature !== 'string' || signature.length === 0) return false;
  const expected = computeStateHmac(state, secret);
  const a = Buffer.from(signature, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}
