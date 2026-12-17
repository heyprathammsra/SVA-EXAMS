import { UserRole } from './auth';
import { ExamRemarksStore, PersistedErpState, resolveLiveExamId } from './erp-persistence';
import { sanitizeMarkValue } from './erp-security';
import {
  ExamConfig,
  getEffectiveExamConfigForClass,
  isPtExam,
  SA_CO_SCHOLASTIC_INDICATOR_KEYS,
  SaCoScholasticIndicatorKey,
  StudentCoScholasticGrades,
  StudentReportRow,
  SubjectBreakdown,
  syncBreakdownWithTotal,
  ClassDefinition,
} from './report-card-types';
import {
  canUserEditCoScholasticExam,
  canUserEditCoScholasticKey,
  canUserEditExam,
  canUserEditSubjectInClass,
  isClassTeacherForSection,
  isCoScholasticSpecialist,
  resolveLiveCoScholasticExamIds,
  TeacherProfile,
} from './teacher-permissions';

import type { MarkDeltaItem } from './marks-delta-shared';
export type { MarkDeltaItem } from './marks-delta-shared';
export { buildDiffMarkDeltasForStudents } from './marks-delta-shared';

export interface ApplyDeltasResult {
  nextState: PersistedErpState;
  dirtyExams: string[];
  appliedCount: number;
  rejectedCount: number;
  appliedSanitizedDeltas: MarkDeltaItem[];
}

function sanitizeText(value: unknown, maxLen = 300): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/[<>]/g, '')
    .slice(0, maxLen);
}

function resolveSubjectConfig(
  examConfigs: Record<string, ExamConfig>,
  examId: string,
  section: string,
  subjectName: string,
  classRegistry?: ClassDefinition[]
) {
  const cfg = examConfigs[examId];
  const defaultMax = isPtExam(cfg?.code || examId) ? 25 : 100;
  if (!cfg) {
    return { maxMarks: defaultMax, components: undefined };
  }
  const effective = getEffectiveExamConfigForClass(cfg, section, classRegistry);
  const sub = effective.subjects.find(
    (s) => s.name.trim().toLowerCase() === subjectName.trim().toLowerCase()
  );
  return {
    maxMarks:
      sub?.maxMarks && Number.isFinite(sub.maxMarks) && sub.maxMarks > 0
        ? sub.maxMarks
        : defaultMax,
    components: sub?.components,
    canonicalName: sub?.name || subjectName,
  };
}

function sanitizeDeltaBreakdown(
  rawBd: SubjectBreakdown | undefined,
  maxMarks: number
): SubjectBreakdown | undefined {
  if (!rawBd || typeof rawBd !== 'object') return undefined;
  const cleaned: SubjectBreakdown = {};
  for (const [key, val] of Object.entries(rawBd)) {
    const cleanKey = sanitizeText(key, 60);
    if (!cleanKey) continue;
    if (val === 'AB') {
      cleaned[cleanKey] = 'AB';
    } else if (typeof val === 'number' && Number.isFinite(val)) {
      cleaned[cleanKey] = Math.min(maxMarks, Math.max(0, Math.round(val * 100) / 100));
    } else if (val === null) {
      cleaned[cleanKey] = null;
    }
  }
  return cleaned;
}

export function applyMarkDeltasToState(params: {
  existingState: PersistedErpState;
  deltas: MarkDeltaItem[];
  role: UserRole;
  teacherProfile?: TeacherProfile | null;
  nowMs?: number;
}): ApplyDeltasResult {
  const {
    existingState,
    deltas,
    role,
    teacherProfile,
    nowMs = Date.now(),
  } = params;

  const isTeacher = role === 'teacher';
  const enforceTeacherScope = isTeacher && Boolean(teacherProfile);
  const isSpecialist = isTeacher && isCoScholasticSpecialist(teacherProfile);
  const lockedLiveExamId = resolveLiveExamId({
    liveExamId: existingState.liveExamId,
    selectedExam: existingState.selectedExam,
    examConfigs: existingState.examConfigs,
  });

  const nextStudents: StudentReportRow[] = existingState.students.map((st) => ({
    ...st,
    marks: { ...(st.marks || {}) },
    breakdowns: st.breakdowns ? { ...st.breakdowns } : {},
    subjectRemarks: st.subjectRemarks ? { ...st.subjectRemarks } : {},
  }));
  const studentIndexById = new Map<string, number>();
  nextStudents.forEach((st, idx) => {
    studentIndexById.set(st.id, idx);
  });

  const nextMarksStore: PersistedErpState['examMarksStore'] = {};
  for (const [exId, byStu] of Object.entries(existingState.examMarksStore || {})) {
    nextMarksStore[exId] = {};
    for (const [stuId, marks] of Object.entries(byStu || {})) {
      nextMarksStore[exId][stuId] = { ...(marks || {}) };
    }
  }

  const nextBreakdownsStore: PersistedErpState['examBreakdownsStore'] = {};
  for (const [exId, byStu] of Object.entries(existingState.examBreakdownsStore || {})) {
    nextBreakdownsStore[exId] = {};
    for (const [stuId, bds] of Object.entries(byStu || {})) {
      nextBreakdownsStore[exId][stuId] = { ...(bds || {}) };
    }
  }

  const nextRemarksStore: ExamRemarksStore = {};
  for (const [exId, byStu] of Object.entries(existingState.examRemarksStore || {})) {
    nextRemarksStore[exId] = {};
    for (const [stuId, remObj] of Object.entries(byStu || {})) {
      nextRemarksStore[exId][stuId] = {
        customRemarks: remObj?.customRemarks,
        subjectRemarks: remObj?.subjectRemarks ? { ...remObj.subjectRemarks } : {},
      };
    }
  }
  if (existingState.selectedExam) {
    if (!nextRemarksStore[existingState.selectedExam]) {
      nextRemarksStore[existingState.selectedExam] = {};
    }
    for (const st of nextStudents) {
      if (!nextRemarksStore[existingState.selectedExam][st.id]) {
        nextRemarksStore[existingState.selectedExam][st.id] = {
          customRemarks: st.customRemarks || '',
          subjectRemarks: st.subjectRemarks ? { ...st.subjectRemarks } : {},
        };
      }
    }
  }

  const nextExamConfigs: Record<string, ExamConfig> = { ...(existingState.examConfigs || {}) };
  let nextLiveExamId = existingState.liveExamId;
  let nextLiveCoScholasticExamIds = existingState.liveCoScholasticExamIds;

  const dirtyExamSet = new Set<string>();
  const appliedSanitizedDeltas: MarkDeltaItem[] = [];
  let appliedCount = 0;
  let rejectedCount = 0;

  const rebuildStudentIndexMap = () => {
    studentIndexById.clear();
    nextStudents.forEach((st, idx) => {
      studentIndexById.set(st.id, idx);
    });
  };

  for (const delta of deltas || []) {
    if (!delta || typeof delta !== 'object') {
      rejectedCount += 1;
      continue;
    }

    if (isSpecialist && delta.kind !== 'student_patch') {
      rejectedCount += 1;
      continue;
    }

    if (delta.kind === 'student_upsert') {
      const incoming = delta.student;
      if (
        !incoming ||
        typeof incoming !== 'object' ||
        typeof incoming.id !== 'string' ||
        !incoming.id.trim() ||
        typeof incoming.section !== 'string' ||
        !incoming.section.trim()
      ) {
        rejectedCount += 1;
        continue;
      }

      const sectionName = sanitizeText(incoming.section, 60);
      const canManage =
        role === 'admin' ||
        (enforceTeacherScope &&
          isClassTeacherForSection(sectionName, 'teacher', teacherProfile));
      if (!canManage) {
        rejectedCount += 1;
        continue;
      }

      const stuId = sanitizeText(incoming.id, 80);
      const existingIdx = studentIndexById.get(stuId);
      const existingStu = existingIdx !== undefined ? nextStudents[existingIdx] : undefined;

      const isSafeAssetUrl =
        typeof incoming.photoUrl === 'string' &&
        /^\/api\/assets\/[a-zA-Z0-9_-]{8,64}$/.test(incoming.photoUrl);
      const isSafeDataUrl =
        typeof incoming.photoUrl === 'string' &&
        incoming.photoUrl.startsWith('data:image/') &&
        incoming.photoUrl.length <= 200000;

      const cleanStu: StudentReportRow = {
        ...(existingStu || incoming),
        id: stuId,
        rollNo: sanitizeText(incoming.rollNo ?? existingStu?.rollNo ?? '', 20),
        name: sanitizeText(incoming.name ?? existingStu?.name ?? '', 120),
        section: sectionName,
        class: sanitizeText(incoming.class ?? existingStu?.class ?? '', 40),
        dob:
          incoming.dob !== undefined
            ? sanitizeText(incoming.dob, 40)
            : existingStu?.dob,
        fatherName:
          incoming.fatherName !== undefined
            ? sanitizeText(incoming.fatherName, 120)
            : existingStu?.fatherName,
        motherName:
          incoming.motherName !== undefined
            ? sanitizeText(incoming.motherName, 120)
            : existingStu?.motherName,
        house:
          incoming.house !== undefined
            ? sanitizeText(incoming.house, 60)
            : existingStu?.house,
        height:
          incoming.height !== undefined
            ? sanitizeText(
                typeof incoming.height === 'number' ? String(incoming.height) : incoming.height,
                20
              )
            : existingStu?.height,
        weight:
          incoming.weight !== undefined
            ? sanitizeText(
                typeof incoming.weight === 'number' ? String(incoming.weight) : incoming.weight,
                20
              )
            : existingStu?.weight,
        attendance:
          incoming.attendance !== undefined
            ? sanitizeText(incoming.attendance, 30)
            : existingStu?.attendance,
        photoUrl:
          incoming.photoUrl !== undefined
            ? isSafeAssetUrl || isSafeDataUrl
              ? incoming.photoUrl
              : undefined
            : existingStu?.photoUrl,
        coScholastic:
          incoming.coScholastic && typeof incoming.coScholastic === 'object'
            ? {
                ...(existingStu?.coScholastic || {}),
                ...(incoming.coScholastic.workEd !== undefined
                  ? { workEd: sanitizeText(incoming.coScholastic.workEd, 40) }
                  : {}),
                ...(incoming.coScholastic.artEd !== undefined
                  ? { artEd: sanitizeText(incoming.coScholastic.artEd, 40) }
                  : {}),
                ...(incoming.coScholastic.healthPe !== undefined
                  ? { healthPe: sanitizeText(incoming.coScholastic.healthPe, 40) }
                  : {}),
                ...(incoming.coScholastic.discipline !== undefined
                  ? { discipline: sanitizeText(incoming.coScholastic.discipline, 40) }
                  : {}),
                ...(incoming.coScholastic.thinkingSkills !== undefined
                  ? { thinkingSkills: sanitizeText(incoming.coScholastic.thinkingSkills, 240) }
                  : {}),
                ...(incoming.coScholastic.socialSkills !== undefined
                  ? { socialSkills: sanitizeText(incoming.coScholastic.socialSkills, 240) }
                  : {}),
                ...(incoming.coScholastic.emotionalSkills !== undefined
                  ? { emotionalSkills: sanitizeText(incoming.coScholastic.emotionalSkills, 240) }
                  : {}),
                ...(incoming.coScholastic.attitudeTeachers !== undefined
                  ? { attitudeTeachers: sanitizeText(incoming.coScholastic.attitudeTeachers, 240) }
                  : {}),
                ...(incoming.coScholastic.attitudeSchoolMates !== undefined
                  ? { attitudeSchoolMates: sanitizeText(incoming.coScholastic.attitudeSchoolMates, 240) }
                  : {}),
                ...(incoming.coScholastic.attitudeSchoolProgrammes !== undefined
                  ? { attitudeSchoolProgrammes: sanitizeText(incoming.coScholastic.attitudeSchoolProgrammes, 240) }
                  : {}),
                ...(incoming.coScholastic.attitudeEnvironment !== undefined
                  ? { attitudeEnvironment: sanitizeText(incoming.coScholastic.attitudeEnvironment, 240) }
                  : {}),
                ...(incoming.coScholastic.valueSystem !== undefined
                  ? { valueSystem: sanitizeText(incoming.coScholastic.valueSystem, 240) }
                  : {}),
                ...(incoming.coScholastic.workEdIndicator !== undefined
                  ? { workEdIndicator: sanitizeText(incoming.coScholastic.workEdIndicator, 240) }
                  : {}),
                ...(incoming.coScholastic.artEdIndicator !== undefined
                  ? { artEdIndicator: sanitizeText(incoming.coScholastic.artEdIndicator, 240) }
                  : {}),
                ...(incoming.coScholastic.literaryCreativeSkills !== undefined
                  ? { literaryCreativeSkills: sanitizeText(incoming.coScholastic.literaryCreativeSkills, 240) }
                  : {}),
                ...(incoming.coScholastic.scientificSkills !== undefined
                  ? { scientificSkills: sanitizeText(incoming.coScholastic.scientificSkills, 240) }
                  : {}),
                ...(incoming.coScholastic.aestheticPerformingArts !== undefined
                  ? { aestheticPerformingArts: sanitizeText(incoming.coScholastic.aestheticPerformingArts, 240) }
                  : {}),
                ...(incoming.coScholastic.sports !== undefined
                  ? { sports: sanitizeText(incoming.coScholastic.sports, 240) }
                  : {}),
                ...(incoming.coScholastic.yoga !== undefined
                  ? { yoga: sanitizeText(incoming.coScholastic.yoga, 240) }
                  : {}),
              }
            : existingStu?.coScholastic,
        marks: existingStu?.marks ? { ...existingStu.marks } : { ...(incoming.marks || {}) },
        breakdowns: existingStu?.breakdowns
          ? { ...existingStu.breakdowns }
          : { ...(incoming.breakdowns || {}) },
        subjectRemarks: existingStu?.subjectRemarks
          ? { ...existingStu.subjectRemarks }
          : { ...(incoming.subjectRemarks || {}) },
        customRemarks:
          incoming.customRemarks !== undefined
            ? sanitizeText(incoming.customRemarks, 500)
            : existingStu?.customRemarks,
      };

      if (existingIdx !== undefined) {
        nextStudents[existingIdx] = cleanStu;
      } else {
        nextStudents.push(cleanStu);
        studentIndexById.set(stuId, nextStudents.length - 1);
      }
      if (existingState.selectedExam) {
        dirtyExamSet.add(existingState.selectedExam);
      }
      appliedCount += 1;
      continue;
    }

    if (delta.kind === 'student_delete') {
      const targetIdx = studentIndexById.get(delta.studentId);
      if (targetIdx === undefined) {
        rejectedCount += 1;
        continue;
      }
      const targetStu = nextStudents[targetIdx];
      const canManage =
        role === 'admin' ||
        (enforceTeacherScope &&
          isClassTeacherForSection(targetStu.section, 'teacher', teacherProfile));
      if (!canManage) {
        rejectedCount += 1;
        continue;
      }

      nextStudents.splice(targetIdx, 1);
      rebuildStudentIndexMap();
      for (const byStu of Object.values(nextMarksStore)) {
        delete byStu[delta.studentId];
      }
      for (const byStu of Object.values(nextBreakdownsStore)) {
        delete byStu[delta.studentId];
      }
      for (const byStu of Object.values(nextRemarksStore)) {
        delete byStu[delta.studentId];
      }
      if (existingState.selectedExam) {
        dirtyExamSet.add(existingState.selectedExam);
      }
      appliedCount += 1;
      continue;
    }

    if (delta.kind === 'exam_config_upsert') {
      if (role !== 'admin') {
        rejectedCount += 1;
        continue;
      }
      const examId = sanitizeText(delta.examId, 60);
      const cfg = delta.examConfig;
      if (
        !examId ||
        !cfg ||
        typeof cfg !== 'object' ||
        !Array.isArray(cfg.subjects) ||
        cfg.subjects.length === 0
      ) {
        rejectedCount += 1;
        continue;
      }
      nextExamConfigs[examId] = {
        ...cfg,
        id: examId,
        code: sanitizeText(cfg.code || examId, 40),
        name: sanitizeText(cfg.name || examId, 120),
      };
      dirtyExamSet.add(examId);
      appliedCount += 1;
      continue;
    }

    if (delta.kind === 'live_exam_change') {
      if (role !== 'admin') {
        rejectedCount += 1;
        continue;
      }
      const nextLive = sanitizeText(delta.liveExamId, 60);
      if (!nextLive || !nextExamConfigs[nextLive]) {
        rejectedCount += 1;
        continue;
      }
      nextLiveExamId = nextLive;
      dirtyExamSet.add(nextLive);
      appliedCount += 1;
      continue;
    }

    if (delta.kind === 'live_coscholastic_exams_change') {
      if (role !== 'admin') {
        rejectedCount += 1;
        continue;
      }
      const resolvedIds = resolveLiveCoScholasticExamIds({
        liveCoScholasticExamIds: Array.isArray(delta.examIds) ? delta.examIds : [],
        liveExamId: nextLiveExamId,
        examConfigs: nextExamConfigs,
      });
      nextLiveCoScholasticExamIds = resolvedIds;
      appliedCount += 1;
      continue;
    }

    const stuIdx = studentIndexById.get(delta.studentId);
    if (stuIdx === undefined) {
      rejectedCount += 1;
      continue;
    }
    const student = nextStudents[stuIdx];

    if (delta.kind === 'subject_mark' || delta.kind === 'internal_breakdown') {
      const examId = sanitizeText(delta.examId, 60);
      if (!examId || !nextExamConfigs[examId]) {
        rejectedCount += 1;
        continue;
      }

      if (isTeacher && lockedLiveExamId && !canUserEditExam(examId, lockedLiveExamId, 'teacher')) {
        rejectedCount += 1;
        continue;
      }

      const subInfo = resolveSubjectConfig(
        nextExamConfigs,
        examId,
        student.section,
        sanitizeText(delta.subject, 60),
        existingState.classes
      );
      const subjectName = subInfo.canonicalName || sanitizeText(delta.subject, 60);
      if (!subjectName) {
        rejectedCount += 1;
        continue;
      }

      if (
        enforceTeacherScope &&
        !canUserEditSubjectInClass(student.section, subjectName, 'teacher', teacherProfile)
      ) {
        rejectedCount += 1;
        continue;
      }

      const rawMark =
        delta.kind === 'subject_mark' ? delta.value : delta.total;
      const cleanMark = sanitizeMarkValue(rawMark, subInfo.maxMarks);

      const cleanBdInput = sanitizeDeltaBreakdown(delta.breakdown, subInfo.maxMarks);
      const resolvedBd =
        cleanMark === null && delta.kind === 'subject_mark'
          ? undefined
          : cleanBdInput ||
            syncBreakdownWithTotal(
              cleanMark,
              subjectName,
              student.section,
              subInfo.components,
              nextBreakdownsStore[examId]?.[student.id]?.[subjectName] ||
                student.breakdowns?.[subjectName]
            );

      if (!nextMarksStore[examId]) nextMarksStore[examId] = {};
      if (!nextMarksStore[examId][student.id]) nextMarksStore[examId][student.id] = {};
      nextMarksStore[examId][student.id][subjectName] = cleanMark;

      if (!nextBreakdownsStore[examId]) nextBreakdownsStore[examId] = {};
      if (!nextBreakdownsStore[examId][student.id]) {
        nextBreakdownsStore[examId][student.id] = {};
      }
      if (resolvedBd && cleanMark !== null) {
        nextBreakdownsStore[examId][student.id][subjectName] = resolvedBd;
      } else {
        delete nextBreakdownsStore[examId][student.id][subjectName];
      }

      // If editing the currently active server exam, also keep student row synced
      if (examId === existingState.selectedExam) {
        student.marks[subjectName] = cleanMark;
        if (!student.breakdowns) student.breakdowns = {};
        if (resolvedBd && cleanMark !== null) {
          student.breakdowns[subjectName] = resolvedBd;
        } else {
          delete student.breakdowns[subjectName];
        }
      }

      dirtyExamSet.add(examId);
      if (delta.kind === 'subject_mark') {
        appliedSanitizedDeltas.push({
          kind: 'subject_mark',
          examId,
          studentId: student.id,
          subject: subjectName,
          value: cleanMark,
          ...(resolvedBd && cleanMark !== null ? { breakdown: resolvedBd } : {}),
        });
      } else {
        appliedSanitizedDeltas.push({
          kind: 'internal_breakdown',
          examId,
          studentId: student.id,
          subject: subjectName,
          total: cleanMark,
          breakdown: resolvedBd && cleanMark !== null ? resolvedBd : {},
        });
      }
      appliedCount += 1;
      continue;
    }

    if (delta.kind === 'student_remark') {
      const rawExamId =
        typeof delta.examId === 'string' ? sanitizeText(delta.examId, 60) : '';
      const targetExamId =
        rawExamId && nextExamConfigs[rawExamId]
          ? rawExamId
          : existingState.selectedExam;

      if (
        isTeacher &&
        lockedLiveExamId &&
        !canUserEditExam(rawExamId || targetExamId, lockedLiveExamId, 'teacher')
      ) {
        rejectedCount += 1;
        continue;
      }

      const cleanRemark = sanitizeText(delta.remark, 500);
      if (!nextRemarksStore[targetExamId]) nextRemarksStore[targetExamId] = {};
      if (!nextRemarksStore[targetExamId][student.id]) {
        nextRemarksStore[targetExamId][student.id] = {
          customRemarks: targetExamId === existingState.selectedExam ? student.customRemarks || '' : '',
          subjectRemarks:
            targetExamId === existingState.selectedExam && student.subjectRemarks
              ? { ...student.subjectRemarks }
              : {},
        };
      }

      if (delta.subject) {
        const subjectName = sanitizeText(delta.subject, 60);
        if (
          enforceTeacherScope &&
          !canUserEditSubjectInClass(student.section, subjectName, 'teacher', teacherProfile)
        ) {
          rejectedCount += 1;
          continue;
        }
        if (!nextRemarksStore[targetExamId][student.id].subjectRemarks) {
          nextRemarksStore[targetExamId][student.id].subjectRemarks = {};
        }
        nextRemarksStore[targetExamId][student.id].subjectRemarks![subjectName] = cleanRemark;
        if (targetExamId === existingState.selectedExam) {
          if (!student.subjectRemarks) student.subjectRemarks = {};
          student.subjectRemarks[subjectName] = cleanRemark;
        }
      } else {
        // Class teacher remark (admin only, preserving existing security rules)
        if (isTeacher) {
          rejectedCount += 1;
          continue;
        }
        nextRemarksStore[targetExamId][student.id].customRemarks = cleanRemark;
        if (targetExamId === existingState.selectedExam) {
          student.customRemarks = cleanRemark;
        }
      }
      if (targetExamId) {
        dirtyExamSet.add(targetExamId);
      }
      appliedSanitizedDeltas.push({
        kind: 'student_remark',
        examId: targetExamId,
        studentId: student.id,
        ...(delta.subject ? { subject: sanitizeText(delta.subject, 60) } : {}),
        remark: cleanRemark,
      });
      appliedCount += 1;
      continue;
    }

    if (delta.kind === 'student_patch') {
      const isAuthorizedSpecialist = isSpecialist;
      const canManageFullStudent =
        role === 'admin' ||
        (!isSpecialist &&
          enforceTeacherScope &&
          isClassTeacherForSection(student.section, 'teacher', teacherProfile));

      if ((!canManageFullStudent && !isAuthorizedSpecialist) || !delta.patch || typeof delta.patch !== 'object') {
        rejectedCount += 1;
        continue;
      }

      if (isAuthorizedSpecialist) {
        const targetExamId =
          (typeof delta.examId === 'string' && delta.examId.trim()) ||
          existingState.selectedExam ||
          '';
        if (
          !canUserEditCoScholasticExam({
            examId: targetExamId,
            liveExamId: existingState.liveExamId,
            liveCoScholasticExamIds: existingState.liveCoScholasticExamIds,
            examConfigs: nextExamConfigs,
            role: 'teacher',
            profile: teacherProfile,
          })
        ) {
          rejectedCount += 1;
          continue;
        }
      }

      const p = delta.patch;
      const cleanPatch: Partial<StudentReportRow> = {};

      if (canManageFullStudent) {
        if (p.rollNo !== undefined) {
          student.rollNo = sanitizeText(p.rollNo, 20);
          cleanPatch.rollNo = student.rollNo;
        }
        if (p.name !== undefined) {
          student.name = sanitizeText(p.name, 120);
          cleanPatch.name = student.name;
        }
        if (p.dob !== undefined) {
          student.dob = sanitizeText(p.dob, 40);
          cleanPatch.dob = student.dob;
        }
        if (p.fatherName !== undefined) {
          student.fatherName = sanitizeText(p.fatherName, 120);
          cleanPatch.fatherName = student.fatherName;
        }
        if (p.motherName !== undefined) {
          student.motherName = sanitizeText(p.motherName, 120);
          cleanPatch.motherName = student.motherName;
        }
        if (p.house !== undefined) {
          student.house = sanitizeText(p.house, 60);
          cleanPatch.house = student.house;
        }
        if (p.height !== undefined) {
          student.height = sanitizeText(typeof p.height === 'number' ? String(p.height) : p.height, 20);
          cleanPatch.height = student.height;
        }
        if (p.weight !== undefined) {
          student.weight = sanitizeText(typeof p.weight === 'number' ? String(p.weight) : p.weight, 20);
          cleanPatch.weight = student.weight;
        }
        if (p.attendance !== undefined) {
          student.attendance = sanitizeText(p.attendance, 30);
          cleanPatch.attendance = student.attendance;
        }
        if (p.photoUrl !== undefined) {
          const isSafeAssetUrl =
            typeof p.photoUrl === 'string' &&
            /^\/api\/assets\/[a-zA-Z0-9_-]{8,64}$/.test(p.photoUrl);
          const isSafeDataUrl =
            typeof p.photoUrl === 'string' &&
            p.photoUrl.startsWith('data:image/') &&
            p.photoUrl.length <= 200000;
          student.photoUrl = isSafeAssetUrl || isSafeDataUrl ? p.photoUrl : undefined;
          cleanPatch.photoUrl = student.photoUrl;
        }
      }

      if (p.coScholastic !== undefined && p.coScholastic && typeof p.coScholastic === 'object') {
        const nextCs: StudentCoScholasticGrades = { ...(student.coScholastic || {}) };
        const patchedCs: Partial<StudentCoScholasticGrades> = {};
        let touchedCsKeys = 0;

        if (canManageFullStudent) {
          if (p.coScholastic.workEd !== undefined) {
            nextCs.workEd = sanitizeText(p.coScholastic.workEd, 40);
            patchedCs.workEd = nextCs.workEd;
            touchedCsKeys += 1;
          }
          if (p.coScholastic.artEd !== undefined) {
            nextCs.artEd = sanitizeText(p.coScholastic.artEd, 40);
            patchedCs.artEd = nextCs.artEd;
            touchedCsKeys += 1;
          }
          if (p.coScholastic.healthPe !== undefined) {
            nextCs.healthPe = sanitizeText(p.coScholastic.healthPe, 40);
            patchedCs.healthPe = nextCs.healthPe;
            touchedCsKeys += 1;
          }
          if (p.coScholastic.discipline !== undefined) {
            nextCs.discipline = sanitizeText(p.coScholastic.discipline, 40);
            patchedCs.discipline = nextCs.discipline;
            touchedCsKeys += 1;
          }
        }

        for (const indicatorKey of SA_CO_SCHOLASTIC_INDICATOR_KEYS) {
          const incomingVal = p.coScholastic[indicatorKey];
          if (incomingVal === undefined) continue;
          if (
            isAuthorizedSpecialist &&
            !canUserEditCoScholasticKey(
              student.section,
              indicatorKey as SaCoScholasticIndicatorKey,
              'teacher',
              teacherProfile
            )
          ) {
            continue;
          }
          const cleanVal = sanitizeText(incomingVal, 240);
          nextCs[indicatorKey] = cleanVal;
          patchedCs[indicatorKey] = cleanVal;
          touchedCsKeys += 1;
        }

        if (touchedCsKeys > 0) {
          student.coScholastic = nextCs;
          cleanPatch.coScholastic = isAuthorizedSpecialist ? patchedCs : student.coScholastic;
        }
      }

      if (Object.keys(cleanPatch).length === 0) {
        rejectedCount += 1;
        continue;
      }

      if (existingState.selectedExam) {
        dirtyExamSet.add(existingState.selectedExam);
      }
      appliedSanitizedDeltas.push({
        kind: 'student_patch',
        studentId: student.id,
        ...(delta.examId ? { examId: sanitizeText(delta.examId, 60) } : {}),
        patch: cleanPatch,
      });
      appliedCount += 1;
    }
  }

  const nextUpdatedAt = Math.max(nowMs, (existingState.updatedAt || 0) + 1);

  return {
    nextState: {
      ...existingState,
      version: 1,
      initialized: true,
      updatedAt: nextUpdatedAt,
      liveExamId: nextLiveExamId,
      ...(Array.isArray(nextLiveCoScholasticExamIds)
        ? { liveCoScholasticExamIds: nextLiveCoScholasticExamIds }
        : {}),
      examConfigs: nextExamConfigs,
      students: nextStudents,
      examMarksStore: nextMarksStore,
      examBreakdownsStore: nextBreakdownsStore,
      examRemarksStore: nextRemarksStore,
    },
    dirtyExams: Array.from(dirtyExamSet),
    appliedCount,
    rejectedCount,
    appliedSanitizedDeltas,
  };
}
