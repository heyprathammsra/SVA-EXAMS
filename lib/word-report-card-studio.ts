import type {
  ReportCardTemplateConfig,
  WordCustomElementBlock,
  WordGradingScaleRow,
} from './report-card-template';
import {
  evaluateWordTableFormula,
  type WordTableBorderEdge,
} from './studio-pro-engine';

/* ============================================================================
   1. PHASE 11 — MODERN SCHOOL LETTERHEAD, CREST & STUDENT PROFILE LAYOUTS
   ============================================================================ */

export type ModernLetterheadPresetId =
  | 'centered-crest'
  | 'split-left-logo'
  | 'soft-accent-band'
  | 'editorial-minimal';

export interface ModernLetterheadPreset {
  id: ModernLetterheadPresetId;
  name: string;
  description: string;
}

export const MODERN_LETTERHEAD_PRESETS: ModernLetterheadPreset[] = [
  {
    id: 'centered-crest',
    name: 'Centered Crest',
    description: 'Balanced centered school name with crest & crisp hairline divider',
  },
  {
    id: 'split-left-logo',
    name: 'Split Left Crest',
    description: 'Left-aligned crest + school identity with optional student photo on right',
  },
  {
    id: 'soft-accent-band',
    name: 'Soft Accent Band',
    description: 'Subtle tinted top header strip with clean typography & hairline border',
  },
  {
    id: 'editorial-minimal',
    name: 'Editorial Minimal',
    description: 'Airy unboxed letterhead with quiet rule and calm student metadata',
  },
];

export function applyModernLetterheadPreset(
  template: ReportCardTemplateConfig,
  presetId: ModernLetterheadPresetId
): ReportCardTemplateConfig {
  const accentWash = template.pageSetup.canvaSecondaryColor || '#EEF2FF';

  if (presetId === 'split-left-logo') {
    return {
      ...template,
      schoolHeader: {
        ...template.schoolHeader,
        visible: true,
        letterheadPreset: 'split-left-logo',
        alignment: 'left',
        showLogo: true,
        showBottomRule: true,
        logoXMm: undefined,
        logoYMm: undefined,
        studentPhotoShape: template.schoolHeader.studentPhotoShape || 'rounded',
      },
      titleBlock: {
        ...template.titleBlock,
        alignment: 'left',
        badgeBanner: false,
      },
      studentTable: {
        ...template.studentTable,
        borderStyle: 'single',
        headerShading: accentWash,
      },
    };
  }

  if (presetId === 'soft-accent-band') {
    return {
      ...template,
      schoolHeader: {
        ...template.schoolHeader,
        visible: true,
        letterheadPreset: 'soft-accent-band',
        alignment: 'center',
        showLogo: true,
        showBottomRule: false,
        logoXMm: undefined,
        logoYMm: undefined,
        studentPhotoShape: 'rounded',
      },
      titleBlock: {
        ...template.titleBlock,
        alignment: 'center',
        badgeBanner: true,
      },
      studentTable: {
        ...template.studentTable,
        borderStyle: 'single',
        headerShading: accentWash,
      },
    };
  }

  if (presetId === 'editorial-minimal') {
    return {
      ...template,
      schoolHeader: {
        ...template.schoolHeader,
        visible: true,
        letterheadPreset: 'editorial-minimal',
        alignment: 'left',
        showLogo: true,
        showBottomRule: true,
        logoXMm: undefined,
        logoYMm: undefined,
        studentPhotoShape: 'circle',
      },
      titleBlock: {
        ...template.titleBlock,
        alignment: 'left',
        badgeBanner: false,
      },
      studentTable: {
        ...template.studentTable,
        borderStyle: 'single',
        headerShading: '#F8FAFC',
      },
    };
  }

  // centered-crest (default modern)
  return {
    ...template,
    schoolHeader: {
      ...template.schoolHeader,
      visible: true,
      letterheadPreset: 'centered-crest',
      alignment: 'center',
      showLogo: true,
      showBottomRule: true,
      logoXMm: undefined,
      logoYMm: undefined,
      studentPhotoShape: template.schoolHeader.studentPhotoShape || 'rounded',
    },
    titleBlock: {
      ...template.titleBlock,
      alignment: 'center',
      badgeBanner: false,
    },
  };
}

export function applyStudentPhotoFramePreset(
  template: ReportCardTemplateConfig,
  shape: 'rect' | 'rounded' | 'circle',
  showPhoto = true
): ReportCardTemplateConfig {
  return {
    ...template,
    schoolHeader: {
      ...template.schoolHeader,
      showStudentPhotoBox: showPhoto,
      studentPhotoShape: shape,
      studentPhotoBorderColor: template.schoolHeader.studentPhotoBorderColor || '#CBD5E1',
      studentPhotoBorderWidthPx: 1,
    },
  };
}

/* ============================================================================
   2. PHASE 12 — SUBTLE PAGE FRAMES, HAIRLINE DIVIDERS & SIGNATURE STRIPS
   ============================================================================ */

export type ModernPageFramePresetId =
  | 'none'
  | 'hairline-slate'
  | 'soft-accent-frame'
  | 'double-academic'
  | 'modern-minimal';

export interface ModernPageFramePreset {
  id: ModernPageFramePresetId;
  name: string;
  description: string;
}

export const MODERN_PAGE_FRAME_PRESETS: ModernPageFramePreset[] = [
  {
    id: 'none',
    name: 'Open Sheet (No Border)',
    description: 'Clean borderless A4 editorial page',
  },
  {
    id: 'hairline-slate',
    name: 'Hairline Slate Frame',
    description: 'Subtle 1px cool-slate perimeter border',
  },
  {
    id: 'soft-accent-frame',
    name: 'Soft Accent Frame',
    description: 'Tinted perimeter frame matched to your active theme',
  },
  {
    id: 'modern-minimal',
    name: 'Modern Minimal Inset',
    description: 'Crisp inset frame with quiet corner precision',
  },
  {
    id: 'double-academic',
    name: 'Classic Double Frame',
    description: 'Formal double-line academic certificate border',
  },
];

export function applyModernPageFramePreset(
  template: ReportCardTemplateConfig,
  presetId: ModernPageFramePresetId
): ReportCardTemplateConfig {
  const accentColor = template.typography.schoolNameColor || '#3730A3';

  if (presetId === 'none') {
    return {
      ...template,
      pageSetup: {
        ...template.pageSetup,
        pageBorderStyle: 'none',
        pageBorderPreset: 'none',
      },
    };
  }
  if (presetId === 'hairline-slate') {
    return {
      ...template,
      pageSetup: {
        ...template.pageSetup,
        pageBorderStyle: 'single',
        pageBorderPreset: 'modern-minimal',
        pageBorderColor: '#CBD5E1',
      },
    };
  }
  if (presetId === 'soft-accent-frame') {
    return {
      ...template,
      pageSetup: {
        ...template.pageSetup,
        pageBorderStyle: 'single',
        pageBorderPreset: 'modern-minimal',
        pageBorderColor: accentColor,
      },
    };
  }
  if (presetId === 'double-academic') {
    return {
      ...template,
      pageSetup: {
        ...template.pageSetup,
        pageBorderStyle: 'double',
        pageBorderPreset: 'classic-double',
        pageBorderColor: accentColor,
      },
    };
  }
  return {
    ...template,
    pageSetup: {
      ...template.pageSetup,
      pageBorderStyle: 'single',
      pageBorderPreset: 'modern-minimal',
      pageBorderColor: '#94A3B8',
    },
  };
}

const NO_EDGE: WordTableBorderEdge = { style: 'none', widthPx: 0, color: 'transparent' };

export function createModernSignatureStripBlock(
  page: 1 | 2 = 1,
  variant: '3-col-academic' | '2-col-compact' | '4-col-with-parent' = '3-col-academic',
  accentColor = '#94A3B8'
): WordCustomElementBlock {
  const id = `sig-strip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const labels =
    variant === '2-col-compact'
      ? ['Class Teacher', 'Principal & School Seal']
      : variant === '4-col-with-parent'
      ? ['Class Teacher', 'Exam In-Charge', 'Parent / Guardian', 'Principal']
      : ['Class Teacher', 'Parent / Guardian', 'Principal'];

  const colCount = labels.length;
  const colWidthPct = Math.floor(100 / colCount);
  const widths = labels.map((_, idx) =>
    idx === colCount - 1 ? 100 - colWidthPct * (colCount - 1) : colWidthPct
  );

  const baselineEdge: WordTableBorderEdge = {
    style: 'solid',
    widthPx: 1,
    color: accentColor,
  };

  const tableCellMeta: NonNullable<WordCustomElementBlock['tableCellMeta']> = {};
  const cellStyles: NonNullable<WordCustomElementBlock['cellStyles']> = {};

  for (let c = 0; c < colCount; c++) {
    tableCellMeta[`0:${c}`] = {
      vAlign: 'bottom',
      borders: { top: NO_EDGE, left: NO_EDGE, right: NO_EDGE, bottom: baselineEdge },
    };
    tableCellMeta[`1:${c}`] = {
      vAlign: 'top',
      borders: { top: NO_EDGE, left: NO_EDGE, right: NO_EDGE, bottom: NO_EDGE },
    };
    cellStyles[`0:${c}`] = { align: 'center', textColor: '#64748B', bgColor: '#FFFFFF' };
    cellStyles[`1:${c}`] = { align: 'center', bold: true, textColor: '#334155', bgColor: '#FFFFFF' };
  }

  return {
    id,
    kind: 'table',
    page,
    placement: page === 2 ? 'page2Bottom' : 'afterRemarksTable',
    title: 'Signature Strip',
    contentTemplate: '',
    alignment: 'center',
    fontSizePx: 11,
    bold: false,
    textColor: '#334155',
    backgroundColor: '#FFFFFF',
    tableHeaderShading: '#FFFFFF',
    borderStyle: 'none',
    borderWidthPx: 0,
    borderColor: '#CBD5E1',
    paddingSize: 'compact',
    tableRows: [
      { id: `${id}-r0`, cells: labels.map(() => ' ') },
      { id: `${id}-r1`, cells: labels },
    ],
    tableRowHeightsPx: {
      [`${id}-r0`]: 36,
      [`${id}-r1`]: 24,
    },
    tableColumnWidthsPct: widths,
    tableCellMeta,
    cellStyles,
  };
}

export function createHairlineDividerBlock(
  page: 1 | 2 = 1,
  style: 'soft-hairline' | 'accent-rule' | 'double-rule' = 'soft-hairline',
  accentColor = '#3730A3'
): WordCustomElementBlock {
  const id = `divider-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  return {
    id,
    kind: 'divider',
    page,
    placement: page === 2 ? 'page2Bottom' : 'afterSubjectsTable',
    title: style === 'accent-rule' ? 'Accent Hairline Divider' : 'Hairline Divider',
    contentTemplate: '',
    alignment: 'center',
    fontSizePx: 11,
    bold: false,
    textColor: style === 'accent-rule' ? accentColor : '#CBD5E1',
    backgroundColor: 'transparent',
    borderStyle: style === 'double-rule' ? 'double' : 'single',
    borderWidthPx: style === 'accent-rule' ? 2 : 1,
    borderColor: style === 'accent-rule' ? accentColor : '#CBD5E1',
    paddingSize: 'compact',
  };
}

/* ============================================================================
   3. PHASE 14 — DYNAMIC EXAM MARKS & CO-SCHOLASTIC TABLE BUILDER
   ============================================================================ */

export type MarksTableColumnToggleKey =
  | 'showSlNo'
  | 'showInternalExamBreakdown'
  | 'showMaxMarks'
  | 'showObtainedMarks'
  | 'showGrade'
  | 'showRemarks'
  | 'softGradeHighlights'
  | 'showPerformanceBars';

export function toggleSubjectsTableColumn(
  template: ReportCardTemplateConfig,
  key: MarksTableColumnToggleKey
): ReportCardTemplateConfig {
  if (key === 'showInternalExamBreakdown') {
    const nextVal =
      template.subjectsTable.showInternalExamBreakdown === 'always'
        ? 'never'
        : template.subjectsTable.showInternalExamBreakdown === 'never'
        ? 'auto'
        : 'always';
    return {
      ...template,
      subjectsTable: {
        ...template.subjectsTable,
        showInternalExamBreakdown: nextVal,
      },
    };
  }
  return {
    ...template,
    subjectsTable: {
      ...template.subjectsTable,
      [key]: !template.subjectsTable[key],
    },
  };
}

export function createCoScholasticTableBlock(
  page: 1 | 2 = 1,
  accentWash = '#EEF2FF',
  accentText = '#1E1B4B'
): WordCustomElementBlock {
  const id = `coscholastic-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  return {
    id,
    kind: 'table',
    page,
    placement: page === 2 ? 'page2Bottom' : 'afterRemarksTable',
    title: 'Co-Scholastic & Discipline',
    contentTemplate: '',
    alignment: 'center',
    fontSizePx: 12,
    bold: false,
    textColor: '#0F172A',
    backgroundColor: '#FFFFFF',
    borderStyle: 'single',
    borderWidthPx: 1,
    borderColor: '#CBD5E1',
    paddingSize: 'compact',
    tableHeaderShading: accentWash,
    tableHeaderTextColor: accentText,
    tableZebraColor: '#F8FAFC',
    tableColumnWidthsPct: [68, 32],
    tableRows: [
      { id: `${id}-r0`, cells: ['Co-Scholastic Area & Discipline (3-Point Scale)', 'Grade'] },
      { id: `${id}-r1`, cells: ['Work Education (or Pre-Vocational Education)', '{{CoScholastic_WorkEd}}'] },
      { id: `${id}-r2`, cells: ['Art Education', '{{CoScholastic_Art}}'] },
      { id: `${id}-r3`, cells: ['Health & Physical Education', '{{CoScholastic_PE}}'] },
      { id: `${id}-r4`, cells: ['Discipline (Attendance, Sincerity, Behaviour, Values)', '{{CoScholastic_Discipline}}'] },
    ],
    cellStyles: {
      '0:0': { align: 'left', bold: true },
      '0:1': { align: 'center', bold: true },
      '1:0': { align: 'left' },
      '1:1': { align: 'center', bold: true },
      '2:0': { align: 'left' },
      '2:1': { align: 'center', bold: true },
      '3:0': { align: 'left' },
      '3:1': { align: 'center', bold: true },
      '4:0': { align: 'left' },
      '4:1': { align: 'center', bold: true },
    },
  };
}

/* ============================================================================
   4. PHASE 15 — LIVE TABLE FORMULAS, GRADING LEGENDS & SOFT HIGHLIGHTS
   ============================================================================ */

export type GradingLegendPresetId =
  | 'cbse-8-point'
  | 'cbse-5-point-primary'
  | 'icse-percentage'
  | 'modern-4-tier';

export interface GradingLegendPreset {
  id: GradingLegendPresetId;
  name: string;
  title: string;
  rows: WordGradingScaleRow[];
}

export const GRADING_LEGEND_PRESETS: GradingLegendPreset[] = [
  {
    id: 'cbse-8-point',
    name: 'CBSE 8-Point Scholastic',
    title: 'Scholastic Grading Scale (CBSE 8-Point)',
    rows: [
      { id: 'cbse8-1', range: '91 – 100', grade: 'A1' },
      { id: 'cbse8-2', range: '81 – 90', grade: 'A2' },
      { id: 'cbse8-3', range: '71 – 80', grade: 'B1' },
      { id: 'cbse8-4', range: '61 – 70', grade: 'B2' },
      { id: 'cbse8-5', range: '51 – 60', grade: 'C1' },
      { id: 'cbse8-6', range: '41 – 50', grade: 'C2' },
      { id: 'cbse8-7', range: '33 – 40', grade: 'D' },
      { id: 'cbse8-8', range: 'Below 33', grade: 'E (Needs Improvement)' },
    ],
  },
  {
    id: 'cbse-5-point-primary',
    name: 'Primary 5-Point Scale',
    title: 'Primary Scholastic Grading Scale',
    rows: [
      { id: 'prim-1', range: '90 – 100%', grade: 'A+ (Outstanding)' },
      { id: 'prim-2', range: '75 – 89%', grade: 'A (Excellent)' },
      { id: 'prim-3', range: '56 – 74%', grade: 'B (Very Good)' },
      { id: 'prim-4', range: '35 – 55%', grade: 'C (Good)' },
      { id: 'prim-5', range: 'Below 35%', grade: 'D (Scope for Improvement)' },
    ],
  },
  {
    id: 'icse-percentage',
    name: 'ICSE Distinction Scale',
    title: 'Assessment Grade Legend',
    rows: [
      { id: 'icse-1', range: '90 – 100%', grade: 'Grade 1 (Distinction)' },
      { id: 'icse-2', range: '80 – 89%', grade: 'Grade 2 (Very Good)' },
      { id: 'icse-3', range: '70 – 79%', grade: 'Grade 3 (Credit)' },
      { id: 'icse-4', range: '60 – 69%', grade: 'Grade 4 (Good)' },
      { id: 'icse-5', range: '45 – 59%', grade: 'Grade 5 (Pass)' },
      { id: 'icse-6', range: 'Below 45%', grade: 'Needs Support' },
    ],
  },
  {
    id: 'modern-4-tier',
    name: 'Modern 4-Tier Competency',
    title: 'Competency Descriptor Scale',
    rows: [
      { id: 'mod-1', range: '85 – 100%', grade: 'Exceeding Expectations' },
      { id: 'mod-2', range: '65 – 84%', grade: 'Meeting Expectations' },
      { id: 'mod-3', range: '40 – 64%', grade: 'Developing Proficiency' },
      { id: 'mod-4', range: 'Below 40%', grade: 'Emerging (Guided Support)' },
    ],
  },
];

export function applyGradingLegendPreset(
  template: ReportCardTemplateConfig,
  presetId: GradingLegendPresetId
): ReportCardTemplateConfig {
  const preset =
    GRADING_LEGEND_PRESETS.find((p) => p.id === presetId) || GRADING_LEGEND_PRESETS[0];
  return {
    ...template,
    page2: {
      ...template.page2,
      showGradingTable: true,
      gradingTableTitle: preset.title,
      customGradingRows: preset.rows.map((r) => ({ ...r })),
    },
  };
}

export function createGradingLegendBlock(
  page: 1 | 2 = 1,
  presetId: GradingLegendPresetId = 'cbse-8-point',
  accentWash = '#EEF2FF',
  accentText = '#1E1B4B'
): WordCustomElementBlock {
  const preset =
    GRADING_LEGEND_PRESETS.find((p) => p.id === presetId) || GRADING_LEGEND_PRESETS[0];
  const id = `grading-legend-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  // Compact horizontal 2-row legend for sleek modern report cards
  const rangeCells = preset.rows.map((r) => r.range);
  const gradeCells = preset.rows.map((r) => r.grade.split(' ')[0]);
  const colWidth = Math.floor(100 / Math.max(1, preset.rows.length));
  const widths = preset.rows.map((_, idx) =>
    idx === preset.rows.length - 1 ? 100 - colWidth * (preset.rows.length - 1) : colWidth
  );

  const cellStyles: NonNullable<WordCustomElementBlock['cellStyles']> = {};
  for (let c = 0; c < preset.rows.length; c++) {
    cellStyles[`0:${c}`] = { align: 'center', bold: true };
    cellStyles[`1:${c}`] = { align: 'center', bold: true, textColor: accentText };
  }

  return {
    id,
    kind: 'table',
    page,
    placement: page === 2 ? 'page2Bottom' : 'afterRemarksTable',
    title: preset.title,
    contentTemplate: '',
    alignment: 'center',
    fontSizePx: 10.5,
    bold: false,
    textColor: '#0F172A',
    backgroundColor: '#FFFFFF',
    borderStyle: 'single',
    borderWidthPx: 1,
    borderColor: '#CBD5E1',
    paddingSize: 'compact',
    tableHeaderShading: accentWash,
    tableHeaderTextColor: accentText,
    tableColumnWidthsPct: widths,
    tableRows: [
      { id: `${id}-r0`, cells: rangeCells },
      { id: `${id}-r1`, cells: gradeCells },
    ],
    cellStyles,
  };
}

export const TABLE_FORMULA_SNIPPETS: Array<{
  label: string;
  formula: string;
  description: string;
}> = [
  { label: 'Sum Above', formula: '=SUM(ABOVE)', description: 'Total all numbers in cells above' },
  { label: 'Average Above', formula: '=AVERAGE(ABOVE)', description: 'Mean of numbers above' },
  { label: 'Sum Left', formula: '=SUM(LEFT)', description: 'Total numbers to the left in this row' },
  { label: 'Average Left', formula: '=AVERAGE(LEFT)', description: 'Average of numbers to the left' },
  { label: 'Highest Above', formula: '=MAX(ABOVE)', description: 'Highest score above' },
  { label: 'Lowest Above', formula: '=MIN(ABOVE)', description: 'Lowest score above' },
  { label: 'Count Above', formula: '=COUNT(ABOVE)', description: 'Count numeric cells above' },
  { label: 'Percent Left', formula: '=PERCENT(LEFT)', description: 'Obtained ÷ Max × 100% from 2 cells left' },
];

export function evaluateEnhancedTableFormula(
  formulaRaw: string,
  rows: Array<{ cells: string[] } | string[]>,
  rowIdx: number,
  colIdx: number
): string {
  const cleaned = formulaRaw.trim().toUpperCase();
  const pctMatch = cleaned.match(/^=\s*PERCENT\s*\(\s*(LEFT|ABOVE)\s*\)$/);
  if (pctMatch) {
    const dir = pctMatch[1];
    const getRowCells = (r: { cells: string[] } | string[] | undefined): string[] =>
      !r ? [] : Array.isArray(r) ? r : r.cells || [];
    const extractNum = (str: string | undefined): number | null => {
      if (!str) return null;
      const m = str.replace(/,/g, '').match(/-?\d+(\.\d+)?/);
      if (!m) return null;
      const n = Number(m[0]);
      return Number.isFinite(n) ? n : null;
    };

    const nums: number[] = [];
    if (dir === 'LEFT') {
      const cells = getRowCells(rows[rowIdx]);
      for (let c = 0; c < colIdx; c++) {
        const n = extractNum(cells[c]);
        if (n !== null) nums.push(n);
      }
    } else {
      for (let r = 0; r < rowIdx; r++) {
        const n = extractNum(getRowCells(rows[r])[colIdx]);
        if (n !== null) nums.push(n);
      }
    }
    if (nums.length >= 2) {
      const a = nums[nums.length - 2];
      const b = nums[nums.length - 1];
      // Support either [Max, Obtained] or [Obtained, Max] smartly: if a >= b && a > 0 -> b/a; else if b > 0 -> a/b
      const [obt, max] = a >= b && a > 0 ? [b, a] : [a, b];
      if (max > 0) {
        return `${((obt / max) * 100).toFixed(1)}%`;
      }
    }
    return '0.0%';
  }

  return evaluateWordTableFormula(formulaRaw, rows, rowIdx, colIdx);
}

export function evaluateAllTableFormulasInBlock(block: WordCustomElementBlock): {
  block: WordCustomElementBlock;
  evaluatedCount: number;
} {
  const rows = block.tableRows || [];
  if (rows.length === 0) return { block, evaluatedCount: 0 };

  let evaluatedCount = 0;
  const workingMatrix: string[][] = rows.map((r) => [...r.cells]);

  for (let rIdx = 0; rIdx < workingMatrix.length; rIdx++) {
    for (let cIdx = 0; cIdx < workingMatrix[rIdx].length; cIdx++) {
      const raw = workingMatrix[rIdx][cIdx] || '';
      if (raw.trim().startsWith('=')) {
        const result = evaluateEnhancedTableFormula(raw, workingMatrix, rIdx, cIdx);
        if (result !== raw) {
          workingMatrix[rIdx][cIdx] = result;
          evaluatedCount += 1;
        }
      }
    }
  }

  if (evaluatedCount === 0) return { block, evaluatedCount: 0 };

  return {
    evaluatedCount,
    block: {
      ...block,
      tableRows: rows.map((r, rIdx) => ({
        ...r,
        cells: workingMatrix[rIdx],
      })),
    },
  };
}

export interface SoftPerformanceHighlight {
  tier: 'distinction' | 'attention';
  bgHex: string;
  textHex: string;
}

/**
 * Returns subtle, print-safe soft-tint highlighting for distinction (A1/A+ or >=90%)
 * or attention flags (D/E/F or <40%) when enabled on the marks table.
 */
export function getSoftPerformanceHighlight(input: {
  grade?: string;
  percentage?: number;
  enabled?: boolean;
}): SoftPerformanceHighlight | null {
  if (!input.enabled) return null;
  const g = (input.grade || '').trim().toUpperCase();
  const pct = typeof input.percentage === 'number' && Number.isFinite(input.percentage) ? input.percentage : null;

  if (g === 'A1' || g === 'A+' || g === 'O' || (pct !== null && pct >= 90)) {
    return {
      tier: 'distinction',
      bgHex: '#ECFDF5',
      textHex: '#065F46',
    };
  }
  if (
    g === 'E' ||
    g === 'F' ||
    g === 'D' ||
    g === 'AB' ||
    g.startsWith('NEEDS') ||
    (pct !== null && pct < 40)
  ) {
    return {
      tier: 'attention',
      bgHex: '#FFFBEB',
      textHex: '#92400E',
    };
  }
  return null;
}
