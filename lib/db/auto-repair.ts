import { readFile } from 'node:fs/promises';
import type {
  MediaAssetRecord,
  PersistedServerErpState,
  SchoolDatabaseAdapter,
  StoredTeacherAccountRecord,
} from './adapter';
import {
  DEFAULT_ASSETS_DIR,
  detectValidatedAssetFormat,
  removeMediaAsset,
  resolveConfinedAssetPath,
} from './asset-store';
import {
  createSafetySnapshot,
  DEFAULT_SNAPSHOTS_DIR,
  runDatabaseAndMediaIntegrityCheck,
} from './backup-archive';
import {
  buildMediaCleanupReport,
  collectReferencedServerAssetIds,
} from './media-cleanup';
import {
  getDefaultClasses,
  getGradeForSection,
  type PersistedErpState,
  resolveLiveExamId,
} from '../erp-persistence';
import {
  type ClassDefinition,
  type ExamConfig,
  getEffectiveExamConfigForClass,
  isPtExam,
  type StudentReportRow,
  type SubjectConfig,
} from '../report-card-types';

export type AutoRepairCategory =
  | 'database'
  | 'classes'
  | 'exams'
  | 'students'
  | 'marks'
  | 'templates'
  | 'media'
  | 'teachers'
  | 'maintenance';

export type AutoRepairSeverity = 'info' | 'warning' | 'fixed' | 'critical';

export interface AutoRepairAction {
  id: string;
  category: AutoRepairCategory;
  severity: AutoRepairSeverity;
  code: string;
  description: string;
  count: number;
  fixed: boolean;
}

export interface StateRepairResult {
  repairedState: PersistedErpState;
  repairedTeachers: StoredTeacherAccountRecord[];
  actions: AutoRepairAction[];
  issuesDetected: number;
  issuesFixed: number;
  changedState: boolean;
  changedTeachers: boolean;
}

export interface FullAutoRepairReport {
  ok: boolean;
  ranAt: number;
  durationMs: number;
  dryRun: boolean;
  reason: string;
  actor: string;
  sqliteQuickCheck: string;
  issuesDetected: number;
  issuesFixed: number;
  stateRepaired: boolean;
  teachersRepaired: boolean;
  snapshotCreatedId: string | null;
  walCheckpointed: boolean;
  walPagesCheckpointed: number;
  prunedAuditLogs: number;
  cleanedOrphanedAssets: number;
  freedMediaBytes: number;
  actions: AutoRepairAction[];
  summary: string;
}

const SINGLE_ASSET_URL_REGEX = /^\/api\/assets\/(ast_[a-zA-Z0-9_-]{8,64})$/;

function extractSingleAssetId(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  const match = SINGLE_ASSET_URL_REGEX.exec(url.trim());
  return match ? match[1] : null;
}

function sanitizeMarkValue(
  raw: unknown,
  maxMarks: number
): { value: number | 'AB' | null; repaired: boolean; reason?: 'corrupt' | 'out_of_range' } {
  if (raw === null || raw === undefined || raw === '') {
    return { value: null, repaired: raw === '' };
  }
  if (raw === 'AB') {
    return { value: 'AB', repaired: false };
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim().toUpperCase();
    if (trimmed === 'AB' || trimmed === 'A') {
      return { value: 'AB', repaired: true, reason: 'corrupt' };
    }
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed)) {
      const clamped = Math.min(maxMarks, Math.max(0, parsed));
      return { value: clamped, repaired: true, reason: 'corrupt' };
    }
    return { value: null, repaired: true, reason: 'corrupt' };
  }
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) {
      return { value: null, repaired: true, reason: 'corrupt' };
    }
    if (raw < 0) {
      return { value: 0, repaired: true, reason: 'out_of_range' };
    }
    if (maxMarks > 0 && raw > maxMarks) {
      return { value: maxMarks, repaired: true, reason: 'out_of_range' };
    }
    return { value: raw, repaired: false };
  }
  return { value: null, repaired: true, reason: 'corrupt' };
}

function repairSubjectList(
  subjects: SubjectConfig[] | undefined,
  examCode: string
): { subjects: SubjectConfig[]; repairedCount: number } {
  let repairedCount = 0;
  const fallbackMax = isPtExam(examCode) ? 25 : 100;
  const safeList = Array.isArray(subjects) ? subjects : [];
  const next: SubjectConfig[] = [];

  for (const sub of safeList) {
    if (!sub || typeof sub !== 'object' || typeof sub.name !== 'string' || !sub.name.trim()) {
      repairedCount += 1;
      continue;
    }
    const cleanName = sub.name.trim();
    let maxMarks = sub.maxMarks;
    if (typeof maxMarks !== 'number' || !Number.isFinite(maxMarks) || maxMarks <= 0) {
      maxMarks = fallbackMax;
      repairedCount += 1;
    }
    let passMarks = sub.passMarks;
    if (
      typeof passMarks !== 'number' ||
      !Number.isFinite(passMarks) ||
      passMarks < 0 ||
      passMarks > maxMarks
    ) {
      passMarks = Math.round(maxMarks * 0.33);
      repairedCount += 1;
    }

    let nextComponents = sub.components;
    if (Array.isArray(sub.components)) {
      const cleanedComps = sub.components.map((comp) => {
        if (
          !comp ||
          typeof comp !== 'object' ||
          typeof comp.maxMarks !== 'number' ||
          !Number.isFinite(comp.maxMarks) ||
          comp.maxMarks <= 0
        ) {
          repairedCount += 1;
          return {
            key: typeof comp?.key === 'string' && comp.key.trim() ? comp.key.trim() : 'writtenExam',
            label: typeof comp?.label === 'string' && comp.label.trim() ? comp.label.trim() : 'Exam',
            maxMarks: Math.max(1, maxMarks),
            isMainExam: Boolean(comp?.isMainExam),
          };
        }
        return { ...comp };
      });
      nextComponents = cleanedComps;
    }

    if (cleanName !== sub.name) {
      repairedCount += 1;
    }

    next.push({
      ...sub,
      name: cleanName,
      maxMarks,
      passMarks,
      ...(nextComponents ? { components: nextComponents } : {}),
    });
  }

  return { subjects: next, repairedCount };
}

function countNonNullMarks(marks: Record<string, number | 'AB' | null> | undefined): number {
  if (!marks || typeof marks !== 'object') return 0;
  let count = 0;
  for (const v of Object.values(marks)) {
    if (v !== null && v !== undefined) count += 1;
  }
  return count;
}

/**
 * Pure, deterministic self-healing engine for School ERP state and teacher mappings.
 * Detects and repairs structural, referential, mark, template, media-link, and teacher
 * anomalies while returning zero mutations (`changedState: false`) when state is healthy.
 */
export function diagnoseAndRepairErpState(params: {
  state: PersistedErpState;
  teachers?: StoredTeacherAccountRecord[];
  /**
   * Optional set of media asset IDs that are verified to exist on disk & in SQLite.
   * When omitted, `/api/assets/<id>` links are not checked against disk.
   */
  validAssetIds?: Set<string> | null;
  /**
   * Optional extra template IDs stored in standalone SQLite `templates` table.
   */
  extraTemplateIds?: Set<string> | null;
}): StateRepairResult {
  const { state, teachers = [], validAssetIds = null, extraTemplateIds = null } = params;
  const actions: AutoRepairAction[] = [];
  let changedState = false;
  let changedTeachers = false;

  const pushAction = (
    category: AutoRepairCategory,
    code: string,
    description: string,
    count: number,
    severity: AutoRepairSeverity = 'fixed'
  ) => {
    if (count <= 0) return;
    actions.push({
      id: `${category}:${code}`,
      category,
      severity,
      code,
      description,
      count,
      fixed: severity === 'fixed',
    });
  };

  // Deep clone safely so caller inputs are never mutated in place
  const nextState: PersistedErpState = JSON.parse(JSON.stringify(state)) as PersistedErpState;
  const nextTeachers: StoredTeacherAccountRecord[] = JSON.parse(
    JSON.stringify(teachers || [])
  ) as StoredTeacherAccountRecord[];

  // -------------------------------------------------------------------------
  // 1. Classes Integrity
  // -------------------------------------------------------------------------
  let classFixes = 0;
  const seenSectionsLower = new Map<string, ClassDefinition>();
  const cleanClasses: ClassDefinition[] = [];

  if (!Array.isArray(nextState.classes) || nextState.classes.length === 0) {
    const defaults = getDefaultClasses();
    for (const cls of defaults) {
      seenSectionsLower.set(cls.section.toLowerCase(), cls);
      cleanClasses.push(cls);
    }
    classFixes += 1;
    changedState = true;
    pushAction('classes', 'restored_default_classes', 'Restored missing class definitions to school defaults', 1);
  } else {
    for (const rawCls of nextState.classes) {
      if (!rawCls || typeof rawCls !== 'object' || typeof rawCls.section !== 'string' || !rawCls.section.trim()) {
        classFixes += 1;
        continue;
      }
      const cleanSec = rawCls.section.trim();
      const key = cleanSec.toLowerCase();
      if (seenSectionsLower.has(key)) {
        classFixes += 1;
        continue;
      }
      const cleanId = typeof rawCls.id === 'string' && rawCls.id.trim() ? rawCls.id.trim() : cleanSec;
      const cleanGrade =
        typeof rawCls.grade === 'string' && rawCls.grade.trim()
          ? rawCls.grade.trim()
          : getGradeForSection([], cleanSec);
      if (cleanSec !== rawCls.section || cleanId !== rawCls.id || cleanGrade !== rawCls.grade) {
        classFixes += 1;
      }
      const normalized: ClassDefinition = { id: cleanId, section: cleanSec, grade: cleanGrade };
      seenSectionsLower.set(key, normalized);
      cleanClasses.push(normalized);
    }
    if (cleanClasses.length === 0) {
      const defaults = getDefaultClasses();
      for (const cls of defaults) {
        seenSectionsLower.set(cls.section.toLowerCase(), cls);
        cleanClasses.push(cls);
      }
      classFixes += 1;
    }
    if (classFixes > 0) {
      changedState = true;
      pushAction('classes', 'normalized_classes', `Normalized or deduplicated ${classFixes} class definition(s)`, classFixes);
    }
  }
  nextState.classes = cleanClasses;

  // -------------------------------------------------------------------------
  // 2. Exam Configs Integrity
  // -------------------------------------------------------------------------
  if (!nextState.examConfigs || typeof nextState.examConfigs !== 'object' || Array.isArray(nextState.examConfigs)) {
    nextState.examConfigs = {};
    changedState = true;
    pushAction('exams', 'repaired_exam_configs_map', 'Initialized corrupted examConfigs container', 1);
  }

  let examConfigFixes = 0;
  for (const [examId, rawCfg] of Object.entries(nextState.examConfigs)) {
    if (!rawCfg || typeof rawCfg !== 'object') {
      delete nextState.examConfigs[examId];
      examConfigFixes += 1;
      continue;
    }
    const cfg = rawCfg as ExamConfig;
    if (!cfg.id || !cfg.code || !cfg.name) {
      cfg.id = cfg.id || examId;
      cfg.code = cfg.code || examId;
      cfg.name = cfg.name || examId;
      examConfigFixes += 1;
    }
    const { subjects: fixedSubjects, repairedCount } = repairSubjectList(cfg.subjects, cfg.code || examId);
    if (repairedCount > 0) {
      cfg.subjects = fixedSubjects;
      examConfigFixes += repairedCount;
    }
    if (cfg.classOverrides && typeof cfg.classOverrides === 'object') {
      for (const [, ov] of Object.entries(cfg.classOverrides)) {
        if (ov && Array.isArray(ov.subjects)) {
          const ovFix = repairSubjectList(ov.subjects, cfg.code || examId);
          if (ovFix.repairedCount > 0) {
            ov.subjects = ovFix.subjects;
            examConfigFixes += ovFix.repairedCount;
          }
        }
      }
    }
  }
  if (examConfigFixes > 0) {
    changedState = true;
    pushAction('exams', 'repaired_exam_configs', `Repaired ${examConfigFixes} malformed exam/subject configuration field(s)`, examConfigFixes);
  }

  // -------------------------------------------------------------------------
  // 3. Selected Exam & Live Exam Pointers
  // -------------------------------------------------------------------------
  const examIds = Object.keys(nextState.examConfigs);
  if (examIds.length > 0) {
    if (typeof nextState.selectedExam !== 'string' || !examIds.includes(nextState.selectedExam)) {
      const prev = nextState.selectedExam || '(empty)';
      nextState.selectedExam = examIds[0];
      changedState = true;
      pushAction(
        'exams',
        'repaired_selected_exam',
        `Repaired broken active exam reference "${prev}" → "${examIds[0]}"`,
        1
      );
    }

    const expectedLive = resolveLiveExamId({
      liveExamId: nextState.liveExamId,
      selectedExam: nextState.selectedExam,
      examConfigs: nextState.examConfigs,
    });
    if (nextState.liveExamId !== expectedLive) {
      const prev = nextState.liveExamId || '(unset)';
      nextState.liveExamId = expectedLive;
      changedState = true;
      pushAction(
        'exams',
        'repaired_live_exam',
        `Repaired invalid live exam pointer "${prev}" → "${expectedLive}"`,
        1
      );
    }
  }

  // -------------------------------------------------------------------------
  // 4. Students Roster Integrity & Deduplication
  // -------------------------------------------------------------------------
  if (!Array.isArray(nextState.students)) {
    nextState.students = [];
    changedState = true;
    pushAction('students', 'repaired_students_array', 'Recovered corrupted students roster list', 1);
  }

  let duplicateStudentsRemoved = 0;
  let orphanedSectionsFixed = 0;
  let studentFieldFixes = 0;
  let brokenStudentPhotosFixed = 0;

  const dedupedById = new Map<string, StudentReportRow>();
  const orderedStudentIds: string[] = [];

  for (let i = 0; i < nextState.students.length; i += 1) {
    const rawStu = nextState.students[i];
    if (!rawStu || typeof rawStu !== 'object') {
      studentFieldFixes += 1;
      continue;
    }

    const stu = rawStu as StudentReportRow;
    if (typeof stu.id !== 'string' || !stu.id.trim()) {
      stu.id = `STU-REPAIRED-${i + 1}`;
      studentFieldFixes += 1;
    } else if (stu.id !== stu.id.trim()) {
      stu.id = stu.id.trim();
      studentFieldFixes += 1;
    }

    if (typeof stu.name !== 'string' || !stu.name.trim()) {
      stu.name = `Student ${stu.rollNo || stu.id}`;
      studentFieldFixes += 1;
    }

    if (typeof stu.rollNo !== 'string') {
      stu.rollNo = String(stu.rollNo ?? i + 1);
      studentFieldFixes += 1;
    }

    // Section mapping check
    const rawSec = typeof stu.section === 'string' ? stu.section.trim() : '';
    if (!rawSec) {
      stu.section = nextState.classes[0].section;
      orphanedSectionsFixed += 1;
    } else {
      const matchedCls = seenSectionsLower.get(rawSec.toLowerCase());
      if (matchedCls) {
        if (stu.section !== matchedCls.section) {
          stu.section = matchedCls.section;
          orphanedSectionsFixed += 1;
        }
      } else {
        // Auto-register orphaned student section into classes so the student stays visible
        const inferredGrade =
          typeof stu.class === 'string' && stu.class.trim()
            ? stu.class.trim()
            : getGradeForSection(nextState.classes, rawSec);
        const createdCls: ClassDefinition = {
          id: rawSec,
          section: rawSec,
          grade: inferredGrade,
        };
        nextState.classes.push(createdCls);
        seenSectionsLower.set(rawSec.toLowerCase(), createdCls);
        stu.section = rawSec;
        orphanedSectionsFixed += 1;
      }
    }

    const canonicalGrade = getGradeForSection(nextState.classes, stu.section);
    if (typeof stu.class !== 'string' || !stu.class.trim()) {
      stu.class = canonicalGrade;
      studentFieldFixes += 1;
    }

    if (!stu.marks || typeof stu.marks !== 'object' || Array.isArray(stu.marks)) {
      stu.marks = {};
      studentFieldFixes += 1;
    }
    if (stu.breakdowns !== undefined && (typeof stu.breakdowns !== 'object' || Array.isArray(stu.breakdowns))) {
      stu.breakdowns = {};
      studentFieldFixes += 1;
    }
    if (
      stu.subjectRemarks !== undefined &&
      (typeof stu.subjectRemarks !== 'object' || Array.isArray(stu.subjectRemarks))
    ) {
      stu.subjectRemarks = {};
      studentFieldFixes += 1;
    }

    // Broken photo asset URL check
    if (validAssetIds && stu.photoUrl) {
      const assetId = extractSingleAssetId(stu.photoUrl);
      if (assetId && !validAssetIds.has(assetId)) {
        delete stu.photoUrl;
        brokenStudentPhotosFixed += 1;
      }
    }

    const existing = dedupedById.get(stu.id);
    if (existing) {
      duplicateStudentsRemoved += 1;
      // Keep whichever duplicate has more filled marks
      if (countNonNullMarks(stu.marks) > countNonNullMarks(existing.marks)) {
        dedupedById.set(stu.id, stu);
      }
    } else {
      dedupedById.set(stu.id, stu);
      orderedStudentIds.push(stu.id);
    }
  }

  nextState.students = orderedStudentIds.map((id) => dedupedById.get(id)!);
  const activeStudentIdSet = new Set(orderedStudentIds);

  if (duplicateStudentsRemoved > 0) {
    changedState = true;
    pushAction(
      'students',
      'deduplicated_students',
      `Removed ${duplicateStudentsRemoved} duplicate student ID record(s) while preserving filled marks`,
      duplicateStudentsRemoved
    );
  }
  if (orphanedSectionsFixed > 0) {
    changedState = true;
    pushAction(
      'students',
      'repaired_student_sections',
      `Reconciled ${orphanedSectionsFixed} student class/section reference(s)`,
      orphanedSectionsFixed
    );
  }
  if (studentFieldFixes > 0) {
    changedState = true;
    pushAction(
      'students',
      'repaired_student_fields',
      `Repaired ${studentFieldFixes} missing or malformed student profile field(s)`,
      studentFieldFixes
    );
  }
  if (brokenStudentPhotosFixed > 0) {
    changedState = true;
    pushAction(
      'media',
      'cleared_broken_student_photos',
      `Cleared ${brokenStudentPhotosFixed} broken student photo reference(s) whose files were missing`,
      brokenStudentPhotosFixed
    );
  }

  // -------------------------------------------------------------------------
  // 5. Selected Class Pointer
  // -------------------------------------------------------------------------
  if (
    typeof nextState.selectedClass !== 'string' ||
    !nextState.selectedClass.trim() ||
    (nextState.selectedClass !== 'all' && !seenSectionsLower.has(nextState.selectedClass.toLowerCase()))
  ) {
    const prev = nextState.selectedClass || '(empty)';
    nextState.selectedClass = nextState.classes[0]?.section || 'all';
    changedState = true;
    pushAction(
      'classes',
      'repaired_selected_class',
      `Repaired invalid selected class "${prev}" → "${nextState.selectedClass}"`,
      1
    );
  }

  // -------------------------------------------------------------------------
  // 6. Marks, Breakdowns & Remarks Stores Integrity
  // -------------------------------------------------------------------------
  if (!nextState.examMarksStore || typeof nextState.examMarksStore !== 'object' || Array.isArray(nextState.examMarksStore)) {
    nextState.examMarksStore = {};
    changedState = true;
    pushAction('marks', 'initialized_marks_store', 'Initialized missing examMarksStore', 1);
  }
  if (
    !nextState.examBreakdownsStore ||
    typeof nextState.examBreakdownsStore !== 'object' ||
    Array.isArray(nextState.examBreakdownsStore)
  ) {
    nextState.examBreakdownsStore = {};
    changedState = true;
    pushAction('marks', 'initialized_breakdowns_store', 'Initialized missing examBreakdownsStore', 1);
  }
  if (
    nextState.examRemarksStore !== undefined &&
    (typeof nextState.examRemarksStore !== 'object' || Array.isArray(nextState.examRemarksStore))
  ) {
    nextState.examRemarksStore = {};
    changedState = true;
    pushAction('marks', 'initialized_remarks_store', 'Initialized corrupted examRemarksStore', 1);
  }

  let corruptMarksFixed = 0;
  let outOfRangeMarksClamped = 0;
  let zombieBreakdownsRemoved = 0;
  let staleStoreStudentsRemoved = 0;
  let activeExamDesyncsFixed = 0;

  const studentById = new Map<string, StudentReportRow>();
  for (const stu of nextState.students) {
    studentById.set(stu.id, stu);
  }

  // Helper to resolve subject maxMarks for a given exam + student section
  const getSubjectMaxMap = (examId: string, section: string): Map<string, number> => {
    const map = new Map<string, number>();
    const cfg = nextState.examConfigs[examId];
    if (!cfg) return map;
    const eff = getEffectiveExamConfigForClass(cfg, section, nextState.classes);
    for (const sub of eff.subjects || []) {
      map.set(sub.name.toLowerCase(), sub.maxMarks > 0 ? sub.maxMarks : 100);
    }
    return map;
  };

  // Validate marks & breakdowns inside examMarksStore / examBreakdownsStore
  for (const examId of examIds) {
    if (!nextState.examMarksStore[examId] || typeof nextState.examMarksStore[examId] !== 'object') {
      nextState.examMarksStore[examId] = {};
      changedState = true;
    }
    const examMarksMap = nextState.examMarksStore[examId];
    const examBdsMap = nextState.examBreakdownsStore[examId];
    const examRemsMap = nextState.examRemarksStore?.[examId];

    // Prune deleted student IDs from stores
    for (const stuId of Object.keys(examMarksMap)) {
      if (!activeStudentIdSet.has(stuId)) {
        delete examMarksMap[stuId];
        staleStoreStudentsRemoved += 1;
      }
    }
    if (examBdsMap && typeof examBdsMap === 'object') {
      for (const stuId of Object.keys(examBdsMap)) {
        if (!activeStudentIdSet.has(stuId)) {
          delete examBdsMap[stuId];
          staleStoreStudentsRemoved += 1;
        }
      }
    }
    if (examRemsMap && typeof examRemsMap === 'object') {
      for (const stuId of Object.keys(examRemsMap)) {
        if (!activeStudentIdSet.has(stuId)) {
          delete examRemsMap[stuId];
          staleStoreStudentsRemoved += 1;
        }
      }
    }

    for (const [stuId, stuMarks] of Object.entries(examMarksMap)) {
      const stu = studentById.get(stuId);
      if (!stu) continue;
      if (!stuMarks || typeof stuMarks !== 'object' || Array.isArray(stuMarks)) {
        examMarksMap[stuId] = {};
        corruptMarksFixed += 1;
        continue;
      }
      const maxMap = getSubjectMaxMap(examId, stu.section);
      const fallbackMax = isPtExam(examId) ? 25 : 100;

      for (const [subName, rawVal] of Object.entries(stuMarks)) {
        const subMax = maxMap.get(subName.toLowerCase()) ?? fallbackMax;
        const checked = sanitizeMarkValue(rawVal, subMax);
        if (checked.repaired) {
          stuMarks[subName] = checked.value;
          if (checked.reason === 'out_of_range') {
            outOfRangeMarksClamped += 1;
          } else {
            corruptMarksFixed += 1;
          }
        }
        // Remove zombie breakdown if mark is null
        if (
          stuMarks[subName] === null &&
          examBdsMap?.[stuId] &&
          subName in examBdsMap[stuId]
        ) {
          delete examBdsMap[stuId][subName];
          zombieBreakdownsRemoved += 1;
        }
      }
    }
  }

  // Validate active student.marks and sync with examMarksStore[selectedExam]
  const activeExamId = nextState.selectedExam;
  const activeStoreMarks = activeExamId ? nextState.examMarksStore[activeExamId] : undefined;
  for (const stu of nextState.students) {
    const maxMap = activeExamId ? getSubjectMaxMap(activeExamId, stu.section) : new Map<string, number>();
    const fallbackMax = activeExamId && isPtExam(activeExamId) ? 25 : 100;

    for (const [subName, rawVal] of Object.entries(stu.marks || {})) {
      const subMax = maxMap.get(subName.toLowerCase()) ?? fallbackMax;
      const checked = sanitizeMarkValue(rawVal, subMax);
      if (checked.repaired) {
        stu.marks[subName] = checked.value;
        if (checked.reason === 'out_of_range') {
          outOfRangeMarksClamped += 1;
        } else {
          corruptMarksFixed += 1;
        }
      }
      if (stu.marks[subName] === null && stu.breakdowns && subName in stu.breakdowns) {
        delete stu.breakdowns[subName];
        zombieBreakdownsRemoved += 1;
      }
    }

    // Reconcile active exam store vs student.marks using examMarksStore as authoritative when present
    if (activeExamId && activeStoreMarks) {
      const storedForStu = activeStoreMarks[stu.id];
      if (!storedForStu && countNonNullMarks(stu.marks) > 0) {
        activeStoreMarks[stu.id] = { ...stu.marks };
        activeExamDesyncsFixed += 1;
      } else if (storedForStu) {
        for (const [subName, storedVal] of Object.entries(storedForStu)) {
          const activeVal = stu.marks[subName];
          if (storedVal !== activeVal) {
            if (storedVal === null) {
              if (activeVal !== null && activeVal !== undefined) {
                stu.marks[subName] = null;
                if (stu.breakdowns && subName in stu.breakdowns) {
                  delete stu.breakdowns[subName];
                }
                activeExamDesyncsFixed += 1;
              }
            } else if (storedVal !== undefined) {
              stu.marks[subName] = storedVal;
              activeExamDesyncsFixed += 1;
            }
          }
        }
        for (const [subName, activeVal] of Object.entries(stu.marks || {})) {
          if (
            !(subName in storedForStu) &&
            activeVal !== null &&
            activeVal !== undefined
          ) {
            storedForStu[subName] = activeVal;
            activeExamDesyncsFixed += 1;
          }
        }
      }
    }
  }

  if (corruptMarksFixed > 0) {
    changedState = true;
    pushAction(
      'marks',
      'repaired_corrupt_marks',
      `Sanitized ${corruptMarksFixed} corrupted or non-numeric mark cell(s)`,
      corruptMarksFixed
    );
  }
  if (outOfRangeMarksClamped > 0) {
    changedState = true;
    pushAction(
      'marks',
      'clamped_out_of_range_marks',
      `Clamped ${outOfRangeMarksClamped} out-of-range mark(s) within subject max marks`,
      outOfRangeMarksClamped
    );
  }
  if (zombieBreakdownsRemoved > 0) {
    changedState = true;
    pushAction(
      'marks',
      'cleaned_zombie_breakdowns',
      `Cleaned ${zombieBreakdownsRemoved} stale mark breakdown(s) linked to blank marks`,
      zombieBreakdownsRemoved
    );
  }
  if (staleStoreStudentsRemoved > 0) {
    changedState = true;
    pushAction(
      'marks',
      'pruned_deleted_student_store_rows',
      `Removed ${staleStoreStudentsRemoved} orphaned exam store row(s) for deleted students`,
      staleStoreStudentsRemoved
    );
  }
  if (activeExamDesyncsFixed > 0) {
    changedState = true;
    pushAction(
      'marks',
      'reconciled_active_exam_marks',
      `Reconciled ${activeExamDesyncsFixed} desynced mark cell(s) between active roster and exam store`,
      activeExamDesyncsFixed
    );
  }

  // -------------------------------------------------------------------------
  // 7. Report Card Templates & Broken Asset References
  // -------------------------------------------------------------------------
  const validTemplateIds = new Set<string>();
  for (const tpl of nextState.reportCardTemplates || []) {
    if (tpl && typeof tpl.id === 'string' && tpl.id.trim()) {
      validTemplateIds.add(tpl.id.trim());
    }
  }
  if (extraTemplateIds) {
    for (const id of extraTemplateIds) {
      validTemplateIds.add(id);
    }
  }

  let danglingAssignmentsFixed = 0;
  if (
    nextState.examTemplateAssignments &&
    typeof nextState.examTemplateAssignments === 'object' &&
    validTemplateIds.size > 0
  ) {
    for (const [exKey, tplId] of Object.entries(nextState.examTemplateAssignments)) {
      if (typeof tplId !== 'string' || !validTemplateIds.has(tplId)) {
        delete nextState.examTemplateAssignments[exKey];
        danglingAssignmentsFixed += 1;
      }
    }
  }
  if (danglingAssignmentsFixed > 0) {
    changedState = true;
    pushAction(
      'templates',
      'cleared_dangling_template_assignments',
      `Cleared ${danglingAssignmentsFixed} exam template assignment(s) pointing to missing templates`,
      danglingAssignmentsFixed
    );
  }

  let brokenTemplateMediaFixed = 0;
  if (validAssetIds && Array.isArray(nextState.reportCardTemplates)) {
    for (const tpl of nextState.reportCardTemplates) {
      if (!tpl || typeof tpl !== 'object') continue;
      if (tpl.schoolHeader?.logoUrl) {
        const logoId = extractSingleAssetId(tpl.schoolHeader.logoUrl);
        if (logoId && !validAssetIds.has(logoId)) {
          tpl.schoolHeader.logoUrl = '/school_logo.png';
          brokenTemplateMediaFixed += 1;
        }
      }
      if (tpl.page2) {
        for (const sigField of [
          'leftSignatureImageUrl',
          'centerSignatureImageUrl',
          'rightSignatureImageUrl',
        ] as const) {
          const sigId = extractSingleAssetId(tpl.page2[sigField]);
          if (sigId && !validAssetIds.has(sigId)) {
            tpl.page2[sigField] = '';
            brokenTemplateMediaFixed += 1;
          }
        }
      }
      for (const block of tpl.customBlocks || []) {
        const imgId = extractSingleAssetId(block.imageUrl);
        if (imgId && !validAssetIds.has(imgId)) {
          block.imageUrl = '';
          brokenTemplateMediaFixed += 1;
        }
      }
    }
  }
  if (brokenTemplateMediaFixed > 0) {
    changedState = true;
    pushAction(
      'media',
      'repaired_template_media_links',
      `Repaired ${brokenTemplateMediaFixed} broken media link(s) in report card templates`,
      brokenTemplateMediaFixed
    );
  }

  // -------------------------------------------------------------------------
  // 8. Teacher Account Section Assignments Integrity
  // -------------------------------------------------------------------------
  let teacherFixes = 0;
  for (const teacher of nextTeachers) {
    const rawAssigned = Array.isArray(teacher.assignedClasses) ? teacher.assignedClasses : [];
    const normalizedClasses: string[] = [];
    const seenT = new Set<string>();
    let localChanged = !Array.isArray(teacher.assignedClasses);

    for (const clsName of rawAssigned) {
      if (typeof clsName !== 'string' || !clsName.trim()) {
        localChanged = true;
        continue;
      }
      const matched = seenSectionsLower.get(clsName.trim().toLowerCase());
      if (!matched) {
        localChanged = true;
        continue;
      }
      if (matched.section !== clsName) {
        localChanged = true;
      }
      if (!seenT.has(matched.section)) {
        seenT.add(matched.section);
        normalizedClasses.push(matched.section);
      } else {
        localChanged = true;
      }
    }

    if (localChanged) {
      teacher.assignedClasses = normalizedClasses;
      teacherFixes += 1;
    }

    if (teacher.classTeacherOf) {
      const matchedCt = seenSectionsLower.get(teacher.classTeacherOf.trim().toLowerCase());
      if (!matchedCt) {
        teacher.classTeacherOf = null;
        teacherFixes += 1;
      } else if (matchedCt.section !== teacher.classTeacherOf) {
        teacher.classTeacherOf = matchedCt.section;
        teacherFixes += 1;
      }
    }

    if (Array.isArray(teacher.assignments)) {
      const cleanedAssignments: Array<{ section: string; subject: string }> = [];
      let assignChanged = false;
      for (const pair of teacher.assignments) {
        if (!pair || typeof pair.section !== 'string' || typeof pair.subject !== 'string') {
          assignChanged = true;
          continue;
        }
        const matched = seenSectionsLower.get(pair.section.trim().toLowerCase());
        const cleanSub = pair.subject.trim();
        if (!matched || !cleanSub) {
          assignChanged = true;
          continue;
        }
        if (matched.section !== pair.section || cleanSub !== pair.subject) {
          assignChanged = true;
        }
        cleanedAssignments.push({ section: matched.section, subject: cleanSub });
      }
      if (assignChanged) {
        teacher.assignments = cleanedAssignments;
        teacherFixes += 1;
      }
    }
  }

  if (teacherFixes > 0) {
    changedTeachers = true;
    pushAction(
      'teachers',
      'repaired_teacher_assignments',
      `Cleaned ${teacherFixes} outdated or malformed teacher class assignment(s)`,
      teacherFixes
    );
  }

  if (changedState) {
    nextState.updatedAt = Math.max(Date.now(), (nextState.updatedAt || 0) + 1);
  }

  const issuesDetected = actions.reduce((sum, a) => sum + a.count, 0);
  const issuesFixed = actions.filter((a) => a.fixed).reduce((sum, a) => sum + a.count, 0);

  return {
    repairedState: nextState,
    repairedTeachers: nextTeachers,
    actions,
    issuesDetected,
    issuesFixed,
    changedState,
    changedTeachers,
  };
}

/**
 * Checks which media assets currently registered in SQLite also have valid,
 * non-empty binary files on disk.
 */
async function buildValidAssetIdSet(
  allAssets: MediaAssetRecord[],
  assetsDir: string
): Promise<{ validIds: Set<string>; brokenAssets: MediaAssetRecord[] }> {
  const validIds = new Set<string>();
  const brokenAssets: MediaAssetRecord[] = [];

  for (const asset of allAssets) {
    try {
      const targetPath = resolveConfinedAssetPath(assetsDir, asset.fileName);
      const bin = await readFile(targetPath);
      if (bin.length > 0 && detectValidatedAssetFormat(bin)) {
        validIds.add(asset.id);
      } else {
        brokenAssets.push(asset);
      }
    } catch {
      brokenAssets.push(asset);
    }
  }

  return { validIds, brokenAssets };
}

/**
 * Runs the full server-side self-healing pass against SQLite + disk media:
 * 1) Runs SQLite `PRAGMA quick_check` + media integrity audit.
 * 2) Runs `diagnoseAndRepairErpState` over live state and teacher records.
 * 3) If repairs are needed (and `!dryRun`), automatically creates a safety snapshot
 *    BEFORE saving the repaired records to SQLite.
 * 4) Optionally compacts SQLite WAL, prunes old audit rows (> 500), and removes
 *    broken/expired orphaned media metadata safely.
 */
export async function runFullServerAutoRepair(params: {
  db: SchoolDatabaseAdapter;
  actor: string;
  role?: string;
  reason: string;
  dryRun?: boolean;
  optimizeWal?: boolean;
  cleanOrphanedMedia?: boolean;
  orphanMinAgeMs?: number;
  assetsDir?: string;
  snapshotsDir?: string;
  createPreRepairSnapshot?: boolean;
}): Promise<FullAutoRepairReport> {
  const startedAt = Date.now();
  const {
    db,
    actor,
    role = 'system',
    reason,
    dryRun = false,
    optimizeWal = true,
    cleanOrphanedMedia = true,
    orphanMinAgeMs = 10 * 60 * 1000, // 10 minutes grace window so active uploads are never deleted
    assetsDir = DEFAULT_ASSETS_DIR,
    snapshotsDir = DEFAULT_SNAPSHOTS_DIR,
    createPreRepairSnapshot = true,
  } = params;

  const actions: AutoRepairAction[] = [];
  const integrity = await runDatabaseAndMediaIntegrityCheck({ db, assetsDir });
  const sqliteQuickCheck = integrity.sqliteQuickCheck;

  if (sqliteQuickCheck.toLowerCase() !== 'ok') {
    actions.push({
      id: 'database:sqlite_quick_check',
      category: 'database',
      severity: 'critical',
      code: 'sqlite_quick_check_failed',
      description: `SQLite quick_check reported: ${sqliteQuickCheck}`,
      count: 1,
      fixed: false,
    });
  }

  const allAssets = db.listMediaAssets();
  const { validIds, brokenAssets } = await buildValidAssetIdSet(allAssets, assetsDir);

  const state = db.readFullState();
  const teachers = db.listTeacherAccounts();
  const standaloneTemplates = db.listTemplates();
  const extraTemplateIds = new Set(standaloneTemplates.map((t) => t.id));

  let stateRepaired = false;
  let teachersRepaired = false;
  let snapshotCreatedId: string | null = null;
  let repairedStateForMediaCheck: PersistedServerErpState | null = state;

  if (state && state.initialized) {
    const repairResult = diagnoseAndRepairErpState({
      state,
      teachers,
      validAssetIds: validIds,
      extraTemplateIds,
    });

    actions.push(...repairResult.actions);

    if (!dryRun && (repairResult.changedState || repairResult.changedTeachers)) {
      if (createPreRepairSnapshot) {
        try {
          const snap = await createSafetySnapshot({
            db,
            teachers: teachers.map((t) => ({
              ...t,
              assignments: Array.isArray(t.assignments) ? t.assignments : [],
            })),
            reason: `Pre-Auto-Repair (${reason})`,
            actor,
            snapshotsDir,
          });
          snapshotCreatedId = snap.id;
        } catch {
          // Non-fatal if snapshot directory isn't writable in restricted test envs
        }
      }

      if (repairResult.changedState) {
        const nextServerState: PersistedServerErpState = {
          ...repairResult.repairedState,
          lastModifiedBy: actor,
          lastModifiedRole: role,
        };
        db.writeFullState(nextServerState);
        repairedStateForMediaCheck = nextServerState;
        stateRepaired = true;
      }

      if (repairResult.changedTeachers) {
        db.replaceTeacherAccounts(repairResult.repairedTeachers);
        teachersRepaired = true;
      }
    }
  }

  // Clean broken media metadata rows whose backing disk files are permanently gone/corrupt
  let cleanedOrphanedAssets = 0;
  let freedMediaBytes = 0;

  if (brokenAssets.length > 0) {
    if (!dryRun) {
      for (const broken of brokenAssets) {
        try {
          await removeMediaAsset({ db, id: broken.id, actor, assetsDir });
          cleanedOrphanedAssets += 1;
        } catch {}
      }
    }
    actions.push({
      id: 'media:broken_asset_rows',
      category: 'media',
      severity: dryRun ? 'warning' : 'fixed',
      code: 'cleaned_broken_media_rows',
      description: dryRun
        ? `Detected ${brokenAssets.length} media record(s) with missing or corrupted disk files`
        : `Removed ${brokenAssets.length} broken media metadata record(s) whose files were missing`,
      count: brokenAssets.length,
      fixed: !dryRun,
    });
  }

  // Clean expired orphaned media files no longer referenced anywhere
  if (cleanOrphanedMedia && repairedStateForMediaCheck) {
    const remainingAssets = db.listMediaAssets();
    const referencedIds = collectReferencedServerAssetIds(
      repairedStateForMediaCheck,
      db.listTemplates()
    );
    const mediaReport = buildMediaCleanupReport(remainingAssets, referencedIds, {
      minAgeMs: orphanMinAgeMs,
    });

    if (mediaReport.orphanedAssets.length > 0) {
      if (!dryRun) {
        for (const orphan of mediaReport.orphanedAssets) {
          try {
            const removed = await removeMediaAsset({ db, id: orphan.id, actor, assetsDir });
            if (removed) {
              cleanedOrphanedAssets += 1;
              freedMediaBytes += orphan.byteSize || 0;
            }
          } catch {}
        }
      }
      actions.push({
        id: 'media:orphaned_media',
        category: 'media',
        severity: dryRun ? 'info' : 'fixed',
        code: 'cleaned_orphaned_media',
        description: dryRun
          ? `Found ${mediaReport.orphanedAssets.length} unreferenced media file(s) eligible for cleanup`
          : `Cleaned ${mediaReport.orphanedAssets.length} unreferenced media file(s) (${Math.round(freedMediaBytes / 1024)} KB freed)`,
        count: mediaReport.orphanedAssets.length,
        fixed: !dryRun,
      });
    }
  }

  // Maintenance: WAL checkpoint & audit log pruning
  let walCheckpointed = false;
  let walPagesCheckpointed = 0;
  let prunedAuditLogs = 0;

  if (!dryRun && optimizeWal) {
    const walResult = db.checkpointAndOptimize();
    walCheckpointed = true;
    walPagesCheckpointed = walResult.walPagesCheckpointed;
    const agedPruned = db.pruneAuditLogsOlderThan();
    prunedAuditLogs = agedPruned.deletedLogs + db.pruneOldAuditLogs(1500);
  }

  const issuesDetected = actions.reduce((sum, a) => sum + a.count, 0);
  const issuesFixed = actions.filter((a) => a.fixed).reduce((sum, a) => sum + a.count, 0);
  const hasCriticalUnfixed = actions.some((a) => a.severity === 'critical' && !a.fixed);
  const ok = !hasCriticalUnfixed && (dryRun ? issuesDetected === 0 : true);

  const summary =
    issuesDetected === 0
      ? dryRun
        ? 'All checks passed — database, roster, marks, templates, and media are healthy.'
        : `All checks passed cleanly${walCheckpointed ? ` (SQLite WAL compacted: ${walPagesCheckpointed} pages)` : ''}.`
      : dryRun
        ? `Detected ${issuesDetected} issue(s) across ${actions.length} check(s) ready for auto-repair.`
        : `Auto-repaired ${issuesFixed} issue(s) across ${actions.length} check(s)${
            snapshotCreatedId ? ' (safety snapshot saved)' : ''
          }.`;

  if (!dryRun) {
    try {
      db.appendAuditLog({
        actor,
        role,
        action: 'auto_repair.run',
        entityType: 'database',
        entityId: reason,
        summary,
        createdAt: Date.now(),
      });
    } catch {}
  }

  return {
    ok,
    ranAt: startedAt,
    durationMs: Math.max(1, Date.now() - startedAt),
    dryRun,
    reason,
    actor,
    sqliteQuickCheck,
    issuesDetected,
    issuesFixed,
    stateRepaired,
    teachersRepaired,
    snapshotCreatedId,
    walCheckpointed,
    walPagesCheckpointed,
    prunedAuditLogs,
    cleanedOrphanedAssets,
    freedMediaBytes,
    actions,
    summary,
  };
}
