import type {
  ExamBreakdownsStore,
  ExamMarksStore,
  ExamRemarksStore,
} from '../erp-persistence';
import { cloneExamConfigs, resolveLiveExamId } from '../erp-persistence';
import type { ClassDefinition, StudentReportRow } from '../report-card-types';
import type { PersistedServerErpState } from './adapter';

export type SessionRolloverMode = 'promote' | 'carry_roster' | 'fresh_empty';

export interface SessionRolloverPreview {
  sessionId: string;
  label: string;
  mode: SessionRolloverMode;
  sourceSessionLabel: string;
  sourceStudentsCount: number;
  resultingStudentsCount: number;
  promotedCount: number;
  graduatedCount: number;
  retainedCount: number;
  classesCount: number;
  examsCount: number;
  promotionSummary: Array<{
    fromSection: string;
    fromGrade: string;
    toSection: string | null;
    toGrade: string | null;
    studentCount: number;
  }>;
}

/**
 * Generates a clean, deterministic academic session ID slug from a human label.
 */
export function sanitizeSessionId(label: string): string {
  const slug = (label || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug || `session-${Date.now()}`;
}

/**
 * Auto-suggests the next academic year label from the current active label
 * (e.g. "2025-2026" -> "2026-2027", "2025-26" -> "2026-27").
 */
export function suggestNextAcademicSessionLabel(currentLabel: string): string {
  const clean = (currentLabel || '').trim();
  const fullMatch = clean.match(/^(\d{4})\s*[-–/]\s*(\d{4})$/);
  if (fullMatch) {
    const start = Number(fullMatch[1]) + 1;
    const end = Number(fullMatch[2]) + 1;
    return `${start}-${end}`;
  }
  const shortMatch = clean.match(/^(\d{4})\s*[-–/]\s*(\d{2})$/);
  if (shortMatch) {
    const start = Number(shortMatch[1]) + 1;
    const end = (Number(shortMatch[2]) + 1) % 100;
    return `${start}-${String(end).padStart(2, '0')}`;
  }
  const year = new Date().getFullYear();
  return `${year}-${year + 1}`;
}

function parseGradeNumber(gradeStr: string): number | null {
  const m = (gradeStr || '').match(/(\d+)/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

/**
 * Builds a deterministic default class-to-next-class promotion map by matching
 * sequential grade numbers (e.g., Class 6 section #1 -> Class 7 section #1).
 * Top-grade sections map to `null` (Graduated / Alumni).
 */
export function buildDefaultPromotionMap(
  classes: ClassDefinition[]
): Record<string, string | null> {
  const byGrade = new Map<number, ClassDefinition[]>();
  for (const cls of classes) {
    const num = parseGradeNumber(cls.grade);
    if (num === null) continue;
    const arr = byGrade.get(num) || [];
    arr.push(cls);
    byGrade.set(num, arr);
  }

  const map: Record<string, string | null> = {};
  for (const cls of classes) {
    const num = parseGradeNumber(cls.grade);
    if (num === null) {
      map[cls.section] = cls.section;
      continue;
    }
    const currentGradeList = byGrade.get(num) || [];
    const nextGradeList = byGrade.get(num + 1) || [];
    if (nextGradeList.length === 0) {
      map[cls.section] = null; // Top grade graduates
      continue;
    }
    const pos = Math.max(
      0,
      currentGradeList.findIndex((c) => c.section === cls.section)
    );
    const target = nextGradeList[Math.min(pos, nextGradeList.length - 1)];
    map[cls.section] = target.section;
  }

  return map;
}

/**
 * Pure, deterministic planner & builder for starting a brand-new Academic Session / Year.
 * Preserves classes, exam configs, and report card templates while supporting:
 *  - `promote`: promotes students to their next grade (graduating top grade) & clears marks
 *  - `carry_roster`: keeps all students in their current classes with cleared marks
 *  - `fresh_empty`: starts with an empty student roster ready for new admissions
 */
export function planAndBuildNewAcademicSession(params: {
  sourceState: PersistedServerErpState;
  label: string;
  mode: SessionRolloverMode;
  promotionMap?: Record<string, string | null>;
  clearMarks?: boolean;
  actor?: string;
  nowMs?: number;
}): {
  preview: SessionRolloverPreview;
  nextState: PersistedServerErpState;
} {
  const {
    sourceState,
    label,
    mode,
    clearMarks = true,
    actor = 'admin',
    nowMs = Date.now(),
  } = params;

  const cleanLabel = label.trim().slice(0, 64);
  const sessionId = sanitizeSessionId(cleanLabel);
  const classes = (sourceState.classes || []).map((c) => ({ ...c }));
  const classBySection = new Map<string, ClassDefinition>();
  for (const c of classes) {
    classBySection.set(c.section.toLowerCase(), c);
  }

  const resolvedMap =
    params.promotionMap && Object.keys(params.promotionMap).length > 0
      ? params.promotionMap
      : buildDefaultPromotionMap(classes);

  const sourceStudents = Array.isArray(sourceState.students) ? sourceState.students : [];
  const nextExamConfigs = cloneExamConfigs(sourceState.examConfigs || {});
  const examIds = Object.keys(nextExamConfigs);
  const nextMarksStore: ExamMarksStore = {};
  const nextBreakdownsStore: ExamBreakdownsStore = {};
  const nextRemarksStore: ExamRemarksStore = {};

  for (const exId of examIds) {
    nextMarksStore[exId] = {};
    nextBreakdownsStore[exId] = {};
    nextRemarksStore[exId] = {};
  }

  let promotedCount = 0;
  let graduatedCount = 0;
  let retainedCount = 0;
  const nextStudents: StudentReportRow[] = [];
  const sectionCounts = new Map<string, { toSection: string | null; count: number }>();

  if (mode !== 'fresh_empty') {
    for (const stu of sourceStudents) {
      const fromSec = (stu.section || '').trim();
      let targetSec: string | null = fromSec;

      if (mode === 'promote') {
        const mapped =
          fromSec in resolvedMap
            ? resolvedMap[fromSec]
            : Object.entries(resolvedMap).find(
                ([k]) => k.toLowerCase() === fromSec.toLowerCase()
              )?.[1];
        targetSec = mapped === undefined ? fromSec : mapped;
      }

      const prevCount = sectionCounts.get(fromSec);
      sectionCounts.set(fromSec, {
        toSection: targetSec,
        count: (prevCount?.count || 0) + 1,
      });

      if (targetSec === null || targetSec === '') {
        graduatedCount += 1;
        continue;
      }

      const targetClassDef = classBySection.get(targetSec.toLowerCase());
      const nextGrade = targetClassDef?.grade || stu.class || '';
      if (mode === 'promote' && targetSec.toLowerCase() !== fromSec.toLowerCase()) {
        promotedCount += 1;
      } else {
        retainedCount += 1;
      }

      const preservedMarks: Record<string, number | 'AB' | null> = {};
      if (!clearMarks) {
        Object.assign(preservedMarks, stu.marks || {});
      }

      const nextStudent: StudentReportRow = {
        ...stu,
        section: targetClassDef?.section || targetSec,
        class: nextGrade,
        attendance: clearMarks ? '' : stu.attendance,
        coScholastic: clearMarks ? undefined : stu.coScholastic,
        marks: preservedMarks,
        breakdowns: clearMarks ? {} : stu.breakdowns ? { ...stu.breakdowns } : {},
        customRemarks: clearMarks ? '' : stu.customRemarks || '',
        subjectRemarks: clearMarks ? {} : stu.subjectRemarks ? { ...stu.subjectRemarks } : {},
      };
      nextStudents.push(nextStudent);

      if (!clearMarks) {
        for (const exId of examIds) {
          if (sourceState.examMarksStore?.[exId]?.[stu.id]) {
            nextMarksStore[exId][stu.id] = { ...sourceState.examMarksStore[exId][stu.id] };
          }
          if (sourceState.examBreakdownsStore?.[exId]?.[stu.id]) {
            nextBreakdownsStore[exId][stu.id] = {
              ...sourceState.examBreakdownsStore[exId][stu.id],
            };
          }
          if (sourceState.examRemarksStore?.[exId]?.[stu.id]) {
            nextRemarksStore[exId][stu.id] = {
              customRemarks: sourceState.examRemarksStore[exId][stu.id].customRemarks || '',
              subjectRemarks: {
                ...(sourceState.examRemarksStore[exId][stu.id].subjectRemarks || {}),
              },
            };
          }
        }
      }
    }

    // Re-number roll numbers sequentially within each promoted section cleanly
    if (mode === 'promote') {
      const grouped = new Map<string, StudentReportRow[]>();
      for (const s of nextStudents) {
        const key = s.section.toLowerCase();
        const arr = grouped.get(key) || [];
        arr.push(s);
        grouped.set(key, arr);
      }
      for (const group of grouped.values()) {
        group.sort((a, b) => a.name.localeCompare(b.name));
        group.forEach((stu, idx) => {
          stu.rollNo = String(idx + 1).padStart(2, '0');
        });
      }
    }
  } else {
    graduatedCount = 0;
    promotedCount = 0;
    retainedCount = 0;
  }

  const promotionSummary = classes.map((cls) => {
    const entry = sectionCounts.get(cls.section);
    const toSec =
      mode === 'fresh_empty'
        ? null
        : entry
          ? entry.toSection
          : mode === 'promote'
            ? (resolvedMap[cls.section] ?? cls.section)
            : cls.section;
    const toClassDef = toSec ? classBySection.get(toSec.toLowerCase()) : null;
    return {
      fromSection: cls.section,
      fromGrade: cls.grade,
      toSection: toSec,
      toGrade: toClassDef?.grade || null,
      studentCount:
        entry?.count ??
        sourceStudents.filter((s) => s.section.toLowerCase() === cls.section.toLowerCase()).length,
    };
  });

  const firstExam = examIds[0] || sourceState.selectedExam || 'SA-1';
  const nextState: PersistedServerErpState = {
    version: 1,
    initialized: true,
    updatedAt: nowMs,
    academicSession: cleanLabel,
    selectedClass: classes[0]?.section || sourceState.selectedClass || 'Diamond',
    selectedExam: firstExam,
    liveExamId: resolveLiveExamId({
      liveExamId: firstExam,
      selectedExam: firstExam,
      examConfigs: nextExamConfigs,
    }),
    classes,
    examConfigs: nextExamConfigs,
    students: nextStudents,
    examMarksStore: nextMarksStore,
    examBreakdownsStore: nextBreakdownsStore,
    examRemarksStore: nextRemarksStore,
    ...(sourceState.reportCardTemplates
      ? { reportCardTemplates: sourceState.reportCardTemplates }
      : {}),
    ...(sourceState.examTemplateAssignments
      ? { examTemplateAssignments: { ...sourceState.examTemplateAssignments } }
      : {}),
    lastModifiedBy: actor,
    lastModifiedRole: 'admin',
  };

  return {
    preview: {
      sessionId,
      label: cleanLabel,
      mode,
      sourceSessionLabel: sourceState.academicSession || '2025-2026',
      sourceStudentsCount: sourceStudents.length,
      resultingStudentsCount: nextStudents.length,
      promotedCount,
      graduatedCount,
      retainedCount,
      classesCount: classes.length,
      examsCount: examIds.length,
      promotionSummary,
    },
    nextState,
  };
}
