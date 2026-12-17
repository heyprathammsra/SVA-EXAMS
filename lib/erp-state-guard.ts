import type { PersistedErpState } from './erp-persistence';

export interface ErpSnapshotComparable {
  liveExamId: string;
  liveCoScholasticExamIds?: string[];
  classes: PersistedErpState['classes'];
  examConfigs: PersistedErpState['examConfigs'];
  students: PersistedErpState['students'];
  examMarksStore: PersistedErpState['examMarksStore'];
  examBreakdownsStore: PersistedErpState['examBreakdownsStore'];
  examRemarksStore?: PersistedErpState['examRemarksStore'];
  reportCardTemplates?: PersistedErpState['reportCardTemplates'];
  examTemplateAssignments?: PersistedErpState['examTemplateAssignments'];
}

function areOptionalMapsEquivalent(
  a: Record<string, unknown> | undefined,
  b: Record<string, unknown> | undefined
): boolean {
  if (a === b) return true;
  const aEmpty = !a || Object.keys(a).length === 0;
  const bEmpty = !b || Object.keys(b).length === 0;
  return aEmpty && bEmpty;
}

function areOptionalArraysEquivalent(
  a: readonly unknown[] | undefined,
  b: readonly unknown[] | undefined
): boolean {
  if (a === b) return true;
  const aEmpty = !a || a.length === 0;
  const bEmpty = !b || b.length === 0;
  return aEmpty && bEmpty;
}

/**
 * Compares two client ERP state snapshots for real data mutations.
 * Treats slim-omitted optional fields (`undefined`) as equivalent to empty
 * initialized containers (`[]` / `{}`) so initial login/hydration never
 * triggers a spurious `POST /api/erp-state`.
 */
export function haveErpSnapshotDataChanged(
  prev: ErpSnapshotComparable,
  next: ErpSnapshotComparable
): boolean {
  return (
    next.liveExamId !== prev.liveExamId ||
    JSON.stringify(next.liveCoScholasticExamIds ?? null) !==
      JSON.stringify(prev.liveCoScholasticExamIds ?? null) ||
    next.classes !== prev.classes ||
    next.examConfigs !== prev.examConfigs ||
    next.students !== prev.students ||
    next.examMarksStore !== prev.examMarksStore ||
    next.examBreakdownsStore !== prev.examBreakdownsStore ||
    !areOptionalMapsEquivalent(prev.examRemarksStore, next.examRemarksStore) ||
    !areOptionalArraysEquivalent(prev.reportCardTemplates, next.reportCardTemplates) ||
    !areOptionalMapsEquivalent(prev.examTemplateAssignments, next.examTemplateAssignments)
  );
}

/**
 * Computes which exam IDs had marks, breakdowns, or remarks modified relative
 * to the previous snapshot so full-state writes do not unnecessarily claim
 * ownership over untouched exams.
 */
export function collectChangedExamIdsForSnapshot(
  prev: ErpSnapshotComparable,
  next: ErpSnapshotComparable,
  selectedExam?: string
): string[] {
  const dirty = new Set<string>();
  const examIds = new Set<string>([
    ...Object.keys(prev.examMarksStore || {}),
    ...Object.keys(next.examMarksStore || {}),
    ...Object.keys(prev.examBreakdownsStore || {}),
    ...Object.keys(next.examBreakdownsStore || {}),
    ...Object.keys(prev.examRemarksStore || {}),
    ...Object.keys(next.examRemarksStore || {}),
  ]);

  for (const examId of examIds) {
    if (
      (prev.examMarksStore || {})[examId] !== (next.examMarksStore || {})[examId] ||
      (prev.examBreakdownsStore || {})[examId] !== (next.examBreakdownsStore || {})[examId] ||
      (prev.examRemarksStore || {})[examId] !== (next.examRemarksStore || {})[examId]
    ) {
      dirty.add(examId);
    }
  }

  if (next.students !== prev.students && selectedExam) {
    // Check if any student's marks/breakdowns/remarks changed inline on the active exam
    if (dirty.has(selectedExam)) {
      return Array.from(dirty);
    }
    const prevById = new Map((prev.students || []).map((st) => [st.id, st]));
    for (const st of next.students || []) {
      const oldSt = prevById.get(st.id);
      if (
        !oldSt ||
        oldSt.marks !== st.marks ||
        oldSt.breakdowns !== st.breakdowns ||
        oldSt.customRemarks !== st.customRemarks ||
        oldSt.subjectRemarks !== st.subjectRemarks
      ) {
        dirty.add(selectedExam);
        break;
      }
    }
  }

  return Array.from(dirty);
}

/**
 * Optimistic concurrency check for `POST /api/erp-state`.
 * Rejects writes from clients whose base snapshot predates the latest server `updatedAt`.
 */
export function isStaleBaseUpdatedAt(params: {
  baseUpdatedAt?: unknown;
  serverUpdatedAt?: unknown;
}): boolean {
  const base = typeof params.baseUpdatedAt === 'number' ? params.baseUpdatedAt : NaN;
  const server = typeof params.serverUpdatedAt === 'number' ? params.serverUpdatedAt : NaN;
  if (!Number.isFinite(server) || server <= 0) return false;
  if (!Number.isFinite(base) || base <= 0) return false;
  return base < server;
}

/**
 * Determines whether a server full-state write should preserve untouched exams'
 * marks/breakdowns/remarks from the authoritative server state instead of
 * letting a scoped save overwrite unrelated exams.
 */
export function resolveDirtyExamWriteScope(dirtyExams?: readonly string[] | null): {
  preserveUntouchedExams: boolean;
  dirtyExamSet: Set<string>;
} {
  if (!Array.isArray(dirtyExams)) {
    return { preserveUntouchedExams: false, dirtyExamSet: new Set() };
  }
  const clean = dirtyExams
    .map((id) => (typeof id === 'string' ? id.trim() : ''))
    .filter(Boolean);
  if (clean.includes('*') || clean.includes('ALL')) {
    return { preserveUntouchedExams: false, dirtyExamSet: new Set(clean) };
  }
  return { preserveUntouchedExams: true, dirtyExamSet: new Set(clean) };
}
