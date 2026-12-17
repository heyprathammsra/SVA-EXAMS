import {
  ComputedStudentResult,
  getPtSubjectDisplayName,
  getSaMarksSubjectLabel,
  getSaRemarksSubjectOrderKey,
  getSaSubjectOrderKey,
} from './report-card-types';
import { getDefaultSubjectRemark } from './remarks-utils';

export type SaSubjectDetail = ComputedStudentResult['subjectDetails'][number];

function fmtMark(v: number | 'AB' | '-' | null | undefined): string {
  if (v === 'AB') return 'AB';
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return '-';
}

function splitInternal20IntoFour(internalTotal: number): [number, number, number, number] {
  const clamped = Math.max(0, Math.min(20, Math.round(internalTotal)));
  const base = Math.floor(clamped / 4);
  const rem = clamped % 4;
  return [
    Math.min(5, base + (rem > 0 ? 1 : 0)),
    Math.min(5, base + (rem > 1 ? 1 : 0)),
    Math.min(5, base + (rem > 2 ? 1 : 0)),
    Math.min(5, base),
  ];
}

export function isSaHindiSubject(name: string): boolean {
  return (name || '').trim().toLowerCase() === 'hindi';
}

export function isSaComputerScienceSubject(name: string): boolean {
  const lower = (name || '').trim().toLowerCase();
  return lower === 'computer science' || lower === 'cs';
}

export function getOrderedSaMarksDetails(result: ComputedStudentResult): SaSubjectDetail[] {
  return [...result.subjectDetails].sort((a, b) => {
    const ka = getSaSubjectOrderKey(a.name);
    const kb = getSaSubjectOrderKey(b.name);
    if (ka !== kb) return ka - kb;
    return a.name.localeCompare(b.name);
  });
}

export function extractSaStandardRowValues(detail: SaSubjectDetail): {
  label: string;
  penPaper: string;
  multipleAssessment: string;
  subjectEnrichment: string;
  portfolio: string;
  writtenExam: string;
  obtained: string;
  grade: string;
} {
  const bd = detail.breakdown;
  const label = getSaMarksSubjectLabel(detail.name);
  const obtained = fmtMark(detail.obtained);

  let penPaper = '-';
  let multipleAssessment = '-';
  let subjectEnrichment = '-';
  let portfolio = '-';
  let writtenExam = '-';

  if (bd) {
    const has4Part =
      bd.penPaper !== undefined ||
      bd.multipleAssessment !== undefined ||
      bd.subjectEnrichment !== undefined ||
      bd.portfolio !== undefined;

    if (has4Part) {
      penPaper = fmtMark(bd.penPaper);
      multipleAssessment = fmtMark(bd.multipleAssessment);
      subjectEnrichment = fmtMark(bd.subjectEnrichment);
      portfolio = fmtMark(bd.portfolio);
    } else if (bd.internalMarks === 'AB') {
      penPaper = 'AB';
      multipleAssessment = 'AB';
      subjectEnrichment = 'AB';
      portfolio = 'AB';
    } else if (typeof bd.internalMarks === 'number') {
      const [p1, p2, p3, p4] = splitInternal20IntoFour(bd.internalMarks);
      penPaper = String(p1);
      multipleAssessment = String(p2);
      subjectEnrichment = String(p3);
      portfolio = String(p4);
    }

    writtenExam = fmtMark(bd.writtenExam);
  } else if (detail.obtained === 'AB') {
    penPaper = 'AB';
    multipleAssessment = 'AB';
    subjectEnrichment = 'AB';
    portfolio = 'AB';
    writtenExam = 'AB';
  }

  return {
    label,
    penPaper,
    multipleAssessment,
    subjectEnrichment,
    portfolio,
    writtenExam,
    obtained,
    grade: detail.grade || '-',
  };
}

export function extractSaHindiRowValues(detail: SaSubjectDetail): {
  listening: string;
  speaking: string;
  project: string;
  saExam: string;
  obtained: string;
  grade: string;
} {
  const bd = detail.breakdown;
  const obtained = fmtMark(detail.obtained);

  let listening = '-';
  let speaking = '-';
  let project = '-';
  let saExam = '-';

  if (bd) {
    if (
      bd.listening !== undefined ||
      bd.speaking !== undefined ||
      bd.project !== undefined ||
      bd.saExam !== undefined
    ) {
      listening = fmtMark(bd.listening);
      speaking = fmtMark(bd.speaking);
      project = fmtMark(bd.project);
      saExam = fmtMark(bd.saExam);
    } else if (typeof bd.writtenExam === 'number' || typeof bd.internalMarks === 'number') {
      // Fallback if Hindi was entered in 80+20 legacy breakdown
      const total = typeof detail.obtained === 'number' ? detail.obtained : 0;
      const saVal = Math.min(45, Math.round(total * 0.45));
      const rem = Math.max(0, total - saVal);
      const listVal = Math.min(20, Math.round(rem * (20 / 55)));
      const spkVal = Math.min(20, Math.round(rem * (20 / 55)));
      const prjVal = Math.max(0, Math.min(15, rem - listVal - spkVal));
      listening = String(listVal);
      speaking = String(spkVal);
      project = String(prjVal);
      saExam = String(saVal);
    }
  } else if (detail.obtained === 'AB') {
    listening = 'AB';
    speaking = 'AB';
    project = 'AB';
    saExam = 'AB';
  }

  return {
    listening,
    speaking,
    project,
    saExam,
    obtained,
    grade: detail.grade || '-',
  };
}

export function extractSaCsRowValues(detail: SaSubjectDetail): {
  practical: string;
  theory: string;
  obtained: string;
  grade: string;
} {
  const bd = detail.breakdown;
  const obtained = fmtMark(detail.obtained);

  let practical = '-';
  let theory = '-';

  if (bd) {
    const rawPractical =
      bd.internalMarks !== undefined
        ? bd.internalMarks
        : bd.practical !== undefined
        ? bd.practical
        : detail.internalObtained;
    const rawTheory =
      bd.writtenExam !== undefined
        ? bd.writtenExam
        : bd.theory !== undefined
        ? bd.theory
        : detail.mainObtained;

    practical = fmtMark(rawPractical);
    theory = fmtMark(rawTheory);
  } else if (detail.obtained === 'AB') {
    practical = 'AB';
    theory = 'AB';
  }

  return {
    practical,
    theory,
    obtained,
    grade: detail.grade || '-',
  };
}

export interface SaRemarkRowItem {
  slNo: number;
  subjectUpper: string;
  remark: string;
}

export function getOrderedSaRemarksRows(result: ComputedStudentResult): SaRemarkRowItem[] {
  const filtered = result.subjectDetails.filter((detail) => {
    if (isSaComputerScienceSubject(detail.name)) {
      // Official PDF lists the 6 core subjects (English, Hindi, Marathi, Mathematics, Science, Social Science);
      // only include Computer Science if a teacher explicitly wrote a custom remark for it.
      return Boolean(detail.remark && detail.remark.trim().length > 0);
    }
    return true;
  });

  const ordered = [...filtered].sort((a, b) => {
    const ka = getSaRemarksSubjectOrderKey(a.name);
    const kb = getSaRemarksSubjectOrderKey(b.name);
    if (ka !== kb) return ka - kb;
    return a.name.localeCompare(b.name);
  });

  return ordered.map((detail, idx) => ({
    slNo: idx + 1,
    subjectUpper: getPtSubjectDisplayName(detail.name),
    remark:
      detail.remark && detail.remark.trim().length > 0
        ? detail.remark.trim()
        : getDefaultSubjectRemark(detail.obtained, detail.maxMarks),
  }));
}

import { isPtExam } from './report-card-types';

export function formatSaPercentage(totalObtained: number, totalMax: number): string {
  if (!totalMax || totalMax <= 0) return '0.00';
  const pct = (totalObtained / totalMax) * 100;
  return Number.isFinite(pct) ? pct.toFixed(2) : '0.00';
}

export function shouldUseSaModeForTemplate(params: {
  officialExactLayout?: string;
  subjectsTableVisible?: boolean;
  examCode: string;
  cumulativeEnabled?: boolean;
}): boolean {
  if (!params.subjectsTableVisible) return false;
  if (params.cumulativeEnabled) return false;
  if (params.officialExactLayout === 'sva-sa-book' || params.officialExactLayout === 'sva-pt-card') {
    return false;
  }
  return !isPtExam(params.examCode || '');
}

/**
 * Scales relative column weights to exact millimeter widths summing precisely to tableWidth.
 */
export function scaleColumnWidthsToTable(weights: number[], tableWidth: number): number[] {
  if (weights.length === 0) return [];
  const safeTableW = Math.max(40, Number(tableWidth.toFixed(2)));
  const totalWeight = weights.reduce((s, w) => s + Math.max(0.1, w), 0);
  const scaled = weights.map((w) =>
    Number(((Math.max(0.1, w) / totalWeight) * safeTableW).toFixed(2))
  );
  const sum = scaled.reduce((s, w) => s + w, 0);
  const delta = Number((safeTableW - sum).toFixed(2));
  if (delta !== 0) {
    // Adjust the widest column so narrow numeric columns never shrink unexpectedly
    let widestIdx = 0;
    for (let i = 1; i < scaled.length; i++) {
      if (scaled[i] > scaled[widestIdx]) widestIdx = i;
    }
    scaled[widestIdx] = Number((scaled[widestIdx] + delta).toFixed(2));
  }
  return scaled;
}

export const SA_10_TRACK_BASE_WEIGHTS = [
  27.87, 16.25, 16.25, 11.63, 20.86, 4.79, 23.08, 14.02, 20.86, 15.39,
];

export function computeSa10TrackWidths(tableWidth: number): number[] {
  return scaleColumnWidthsToTable(SA_10_TRACK_BASE_WEIGHTS, tableWidth);
}

export function computeSaRemarksWidths(tableWidth: number): [number, number, number] {
  const widths = scaleColumnWidthsToTable([15.9, 43.9, 111.2], tableWidth);
  return [widths[0], widths[1], widths[2]];
}

export function computeStudentParticularsColumnWidths(tableWidth: number): number[] {
  return scaleColumnWidthsToTable([11.5, 14.0, 15.0, 3.0, 11.0, 8.0, 7.0, 6.0, 8.0, 16.5], tableWidth);
}

export function computeSummaryStripColumnWidths(
  tableWidth: number,
  mode: 'classic-6' | 'modern-3' = 'classic-6'
): number[] {
  if (mode === 'modern-3') {
    return scaleColumnWidthsToTable([34, 34, 32], tableWidth);
  }
  return scaleColumnWidthsToTable([14, 13, 19, 24, 16, 14], tableWidth);
}

export function computeCustomSubjectsColumnWidths(opts: {
  tableWidth: number;
  showSlNo: boolean;
  showBreakdownCols: boolean;
  showMaxMarks: boolean;
  showObtainedMarks: boolean;
  showGrade: boolean;
  showRemarks: boolean;
}): number[] {
  const weights: number[] = [];
  if (opts.showSlNo) weights.push(9);
  weights.push(opts.showRemarks ? 23 : 38);
  if (opts.showBreakdownCols) {
    weights.push(13);
    weights.push(13);
  }
  if (opts.showMaxMarks) weights.push(9.5);
  if (opts.showObtainedMarks) weights.push(12);
  if (opts.showGrade) weights.push(9.5);
  if (opts.showRemarks) weights.push(38);
  return scaleColumnWidthsToTable(weights, opts.tableWidth);
}

export function computeCumulativeColumnWidths(opts: {
  tableWidth: number;
  showSlNo: boolean;
  termCount: number;
  showWeightedFinal: boolean;
}): number[] {
  const weights: number[] = [];
  if (opts.showSlNo) weights.push(8);
  weights.push(28);
  for (let i = 0; i < opts.termCount; i++) {
    weights.push(15);
  }
  if (opts.showWeightedFinal) weights.push(13);
  weights.push(10);
  return scaleColumnWidthsToTable(weights, opts.tableWidth);
}

