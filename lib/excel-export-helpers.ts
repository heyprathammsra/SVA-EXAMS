import {
  SubjectConfig,
  InternalComponentConfig,
  SubjectBreakdown,
  getDefaultSubjectComponents,
} from '@/lib/report-card-types';

const CONSOLIDATED_SUBJECT_ORDER: Record<string, number> = {
  english: 1,
  hindi: 2,
  marathi: 3,
  maths: 4,
  mathematics: 4,
  science: 5,
  'social science': 6,
  ss: 6,
  'computer science': 7,
  cs: 7,
};

/**
 * Orders subjects to match the exact sequence in Consolidated Sheet:
 * ENGLISH, HINDI, MARATHI, MATHS, SCIENCE, SOCIAL SCIENCE, COMPUTER SCIENCE
 */
export const orderSubjectsForConsolidated = (subjects: SubjectConfig[]): SubjectConfig[] =>
  [...subjects].sort(
    (a, b) =>
      (CONSOLIDATED_SUBJECT_ORDER[a.name.trim().toLowerCase()] ?? 99) -
      (CONSOLIDATED_SUBJECT_ORDER[b.name.trim().toLowerCase()] ?? 99)
  );

/** Computes standard CBSE 9-point scale letter grade based on percentage / marks out of 100 */
export const computeCbseGrade = (score: number): string =>
  score >= 91
    ? 'A1'
    : score >= 81
    ? 'A2'
    : score >= 71
    ? 'B1'
    : score >= 61
    ? 'B2'
    : score >= 51
    ? 'C1'
    : score >= 41
    ? 'C2'
    : score >= 32
    ? 'D'
    : score >= 20
    ? 'E1'
    : 'E2';

/** Resolves the assessment components for a subject to match the reference sheet columns */
export function resolveSubjectComponentsForExport(
  sub: SubjectConfig,
  examCode: string,
  sampleBreakdown?: SubjectBreakdown
): InternalComponentConfig[] {
  const lower = sub.name.trim().toLowerCase();
  const isSummative =
    examCode.toUpperCase().startsWith('SA') || (sub.maxMarks || 100) === 100;

  if (!isSummative && (!sub.components || sub.components.length <= 1)) {
    return [
      {
        key: 'writtenExam',
        label: examCode,
        maxMarks: sub.maxMarks || 20,
        isMainExam: true,
      },
    ];
  }

  const isGeneric5Part =
    sub.components && sub.components.length === 5 && sub.components[0]?.key === 'penPaper';

  if (
    lower === 'hindi' &&
    sampleBreakdown &&
    (sampleBreakdown.listening !== undefined ||
      sampleBreakdown.speaking !== undefined ||
      sampleBreakdown.project !== undefined) &&
    (!sub.components || sub.components.length === 0 || isGeneric5Part)
  ) {
    return getDefaultSubjectComponents('Hindi', examCode);
  }

  if (
    (lower === 'computer science' || lower === 'cs') &&
    sampleBreakdown?.internalMarks !== undefined &&
    (!sub.components || sub.components.length === 0 || isGeneric5Part)
  ) {
    return getDefaultSubjectComponents('Computer Science', examCode);
  }

  return sub.components && sub.components.length > 0
    ? sub.components
    : getDefaultSubjectComponents(sub.name, examCode);
}

/** Formats a component column header in Row 4 to match the reference sheet */
export function formatComponentColumnHeader(
  comp: InternalComponentConfig,
  examCode: string
): string {
  const rawLabel = (comp.label || examCode).trim().toUpperCase();
  if (comp.isMainExam) {
    if (rawLabel === 'SA-1' || rawLabel === 'SA -1' || rawLabel === 'SA-1 MAIN EXAM') {
      return `SA -1 ${comp.maxMarks}`;
    }
    if (rawLabel === 'SA-2' || rawLabel === 'SA -2' || rawLabel === 'SA-2 MAIN EXAM') {
      return `SA -2 ${comp.maxMarks}`;
    }
  }
  return `${rawLabel} ${comp.maxMarks}`;
}
