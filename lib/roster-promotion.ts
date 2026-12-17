import type { StudentReportRow } from './report-card-types';

export interface RollRenumberPatch {
  studentId: string;
  studentName: string;
  previousRollNo: string;
  nextRollNo: string;
}

/**
 * Computes clean sequential roll-number patches (01, 02, ...) for all students in `section`.
 * Preserves existing student IDs, marks, photos, and remarks while eliminating duplicates or gaps.
 */
export function buildSequentialRollPatches(
  students: StudentReportRow[],
  section: string,
  sortMode: 'roll-then-name' | 'alphabetical' = 'roll-then-name'
): {
  patchesByStudentId: Record<string, Partial<StudentReportRow>>;
  changes: RollRenumberPatch[];
  totalInSection: number;
} {
  const targetKey = (section || '').trim().toLowerCase();
  const inSection = students.filter((s) => (s.section || '').trim().toLowerCase() === targetKey);

  const sorted = [...inSection].sort((a, b) => {
    if (sortMode === 'alphabetical') {
      return (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' });
    }
    const numA = parseInt(a.rollNo || '', 10);
    const numB = parseInt(b.rollNo || '', 10);
    const aValid = Number.isFinite(numA);
    const bValid = Number.isFinite(numB);
    if (aValid && bValid && numA !== numB) return numA - numB;
    if (aValid !== bValid) return aValid ? -1 : 1;
    return (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' });
  });

  const padWidth = sorted.length >= 100 ? 3 : 2;
  const patchesByStudentId: Record<string, Partial<StudentReportRow>> = {};
  const changes: RollRenumberPatch[] = [];

  sorted.forEach((stu, idx) => {
    const nextRollNo = String(idx + 1).padStart(padWidth, '0');
    const prevRoll = (stu.rollNo || '').trim();
    if (prevRoll !== nextRollNo) {
      patchesByStudentId[stu.id] = { rollNo: nextRollNo };
      changes.push({
        studentId: stu.id,
        studentName: stu.name || stu.id,
        previousRollNo: prevRoll,
        nextRollNo,
      });
    }
  });

  return {
    patchesByStudentId,
    changes,
    totalInSection: sorted.length,
  };
}

export const PROMOTION_GRADUATE_ACTION = '__GRADUATE__';
export const PROMOTION_KEEP_ACTION = '__KEEP__';

export interface PromotionSectionPreview {
  sourceSection: string;
  targetSection: string;
  action: 'promote' | 'graduate' | 'keep';
  studentCount: number;
}

export interface AcademicPromotionPlan {
  promotedCount: number;
  graduatedCount: number;
  keptCount: number;
  totalBefore: number;
  totalAfter: number;
  renumberedCount: number;
  sectionSummaries: PromotionSectionPreview[];
  nextStudents: StudentReportRow[];
  graduatedStudentIds: string[];
}

/**
 * Pure, deterministic Academic Year Promotion Planner.
 * Maps each source section to:
 *  - another section name (promotes students, updating both `section` and `class` grade label),
 *  - `__GRADUATE__` (removes graduating cohort from active roster), or
 *  - `__KEEP__` / empty (leaves students in their current section).
 * Optionally normalizes roll numbers (01..N) in all destination sections and resets attendance.
 */
export function buildAcademicPromotionPlan(params: {
  students: StudentReportRow[];
  classes: Array<{ id?: string; grade: string; section: string }>;
  mappings: Record<string, string>;
  normalizeRolls?: boolean;
  resetAttendance?: boolean;
}): AcademicPromotionPlan {
  const {
    students,
    classes,
    mappings,
    normalizeRolls = true,
    resetAttendance = false,
  } = params;

  const gradeBySection = new Map<string, string>();
  for (const cls of classes) {
    const sec = (cls.section || '').trim();
    if (!sec) continue;
    gradeBySection.set(sec.toLowerCase(), (cls.grade || '').trim());
  }

  // Normalize mapping keys by lowercased source section
  const normalizedMappings = new Map<string, string>();
  for (const [src, dst] of Object.entries(mappings || {})) {
    const cleanSrc = src.trim().toLowerCase();
    const cleanDst = typeof dst === 'string' ? dst.trim() : '';
    if (cleanSrc && cleanDst) {
      normalizedMappings.set(cleanSrc, cleanDst);
    }
  }

  let promotedCount = 0;
  let graduatedCount = 0;
  let keptCount = 0;
  const graduatedStudentIds: string[] = [];
  const nextStudents: StudentReportRow[] = [];
  const summaryCounter = new Map<string, PromotionSectionPreview>();
  const touchedTargetSections = new Set<string>();

  for (const stu of students) {
    const srcSec = (stu.section || '').trim();
    const srcKey = srcSec.toLowerCase();
    const rawTarget = normalizedMappings.get(srcKey) || PROMOTION_KEEP_ACTION;

    if (rawTarget === PROMOTION_GRADUATE_ACTION) {
      graduatedCount += 1;
      graduatedStudentIds.push(stu.id);
      const sumKey = `${srcKey}->GRADUATE`;
      const existingSum = summaryCounter.get(sumKey) || {
        sourceSection: srcSec || '(Unassigned)',
        targetSection: 'Graduated / Archived',
        action: 'graduate' as const,
        studentCount: 0,
      };
      existingSum.studentCount += 1;
      summaryCounter.set(sumKey, existingSum);
      continue;
    }

    const isKeep =
      rawTarget === PROMOTION_KEEP_ACTION ||
      rawTarget.toLowerCase() === srcKey;

    if (isKeep) {
      keptCount += 1;
      const cloned: StudentReportRow = resetAttendance
        ? { ...stu, attendance: '' }
        : { ...stu };
      nextStudents.push(cloned);
      const sumKey = `${srcKey}->KEEP`;
      const existingSum = summaryCounter.get(sumKey) || {
        sourceSection: srcSec || '(Unassigned)',
        targetSection: srcSec || '(Unassigned)',
        action: 'keep' as const,
        studentCount: 0,
      };
      existingSum.studentCount += 1;
      summaryCounter.set(sumKey, existingSum);
    } else {
      promotedCount += 1;
      const targetGradeRaw = gradeBySection.get(rawTarget.toLowerCase()) || stu.class || '';
      const cleanClassNumber = targetGradeRaw.replace(/^Class\s+/i, '').trim() || targetGradeRaw;
      const promotedStu: StudentReportRow = {
        ...stu,
        section: rawTarget,
        class: cleanClassNumber || stu.class,
        ...(resetAttendance ? { attendance: '' } : {}),
      };
      nextStudents.push(promotedStu);
      touchedTargetSections.add(rawTarget);

      const sumKey = `${srcKey}->${rawTarget.toLowerCase()}`;
      const existingSum = summaryCounter.get(sumKey) || {
        sourceSection: srcSec || '(Unassigned)',
        targetSection: rawTarget,
        action: 'promote' as const,
        studentCount: 0,
      };
      existingSum.studentCount += 1;
      summaryCounter.set(sumKey, existingSum);
    }
  }

  let renumberedCount = 0;
  if (normalizeRolls && touchedTargetSections.size > 0) {
    for (const targetSec of touchedTargetSections) {
      const rollPlan = buildSequentialRollPatches(nextStudents, targetSec, 'alphabetical');
      renumberedCount += rollPlan.changes.length;
      for (let i = 0; i < nextStudents.length; i += 1) {
        const patch = rollPlan.patchesByStudentId[nextStudents[i].id];
        if (patch && typeof patch.rollNo === 'string') {
          nextStudents[i] = { ...nextStudents[i], rollNo: patch.rollNo };
        }
      }
    }
  }

  return {
    promotedCount,
    graduatedCount,
    keptCount,
    totalBefore: students.length,
    totalAfter: nextStudents.length,
    renumberedCount,
    sectionSummaries: Array.from(summaryCounter.values()),
    nextStudents,
    graduatedStudentIds,
  };
}

