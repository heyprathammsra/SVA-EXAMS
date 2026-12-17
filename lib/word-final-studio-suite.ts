import type {
  ComputedStudentResult,
  ExamConfig,
} from './report-card-types';
import {
  analyzeTemplatePrintReadiness,
  autoFitTemplateToOnePage,
  buildMailMergeTokenMap,
  createOfficialSvaReportCardTemplate,
  type ReportCardTemplateConfig,
} from './report-card-template';
import {
  applyEditorialFontPairing,
  applyModernSoftAccentTheme,
  type EditorialFontPairingId,
  type ModernSoftAccentThemeId,
} from './word-modern-themes';
import {
  applyGradingLegendPreset,
  applyModernLetterheadPreset,
  applyModernPageFramePreset,
  createCoScholasticTableBlock,
  createModernSignatureStripBlock,
  type ModernLetterheadPresetId,
  type ModernPageFramePresetId,
} from './word-report-card-studio';

/* ============================================================================
   1. PHASE 16 — CLEAN VISUAL PERFORMANCE BARS & VERIFICATION QR
   ============================================================================ */

export interface SubjectPerformanceBarItem {
  subject: string;
  obtainedLabel: string;
  maxMarks: number;
  percent: number;
  barColorHex: string;
}

export function buildSubjectPerformanceBarsData(
  result: ComputedStudentResult,
  accentHex = '#3730A3'
): SubjectPerformanceBarItem[] {
  return (result.subjectDetails || []).map((detail) => {
    const numObt = typeof detail.obtained === 'number' ? detail.obtained : 0;
    const max = detail.maxMarks > 0 ? detail.maxMarks : 100;
    const pct = Math.max(0, Math.min(100, Math.round((numObt / max) * 100)));
    const barColorHex =
      pct >= 90 ? '#059669' : pct < 40 ? '#D97706' : accentHex;
    return {
      subject: detail.name,
      obtainedLabel:
        detail.obtained === 'AB'
          ? 'AB'
          : detail.obtained !== null && detail.obtained !== undefined
          ? `${detail.obtained}/${max}`
          : `-/${max}`,
      maxMarks: max,
      percent: detail.obtained === 'AB' ? 0 : pct,
      barColorHex,
    };
  });
}

/* ============================================================================
   2. PHASE 17 & 18 — MARGINS, COLUMNS & HEADER/FOOTER PRESETS
   ============================================================================ */

export type PageMarginPresetId = 'normal' | 'narrow' | 'modern-airy' | 'wide';

export interface PageMarginPreset {
  id: PageMarginPresetId;
  label: string;
  summary: string;
  margins: { topMm: number; rightMm: number; bottomMm: number; leftMm: number };
}

export const PAGE_MARGIN_PRESETS: PageMarginPreset[] = [
  {
    id: 'normal',
    label: 'Normal (14mm)',
    summary: 'Balanced academic A4 framing',
    margins: { topMm: 14, rightMm: 14, bottomMm: 14, leftMm: 14 },
  },
  {
    id: 'narrow',
    label: 'Narrow (9mm)',
    summary: 'Maximizes room for dense marks tables',
    margins: { topMm: 9, rightMm: 9, bottomMm: 9, leftMm: 9 },
  },
  {
    id: 'modern-airy',
    label: 'Modern Airy (18mm)',
    summary: 'Editorial whitespace for premium report cards',
    margins: { topMm: 18, rightMm: 18, bottomMm: 18, leftMm: 18 },
  },
  {
    id: 'wide',
    label: 'Wide (22mm)',
    summary: 'Generous binding margin for certificates',
    margins: { topMm: 20, rightMm: 22, bottomMm: 20, leftMm: 22 },
  },
];

export function applyPageMarginPreset(
  template: ReportCardTemplateConfig,
  presetId: PageMarginPresetId
): ReportCardTemplateConfig {
  const preset =
    PAGE_MARGIN_PRESETS.find((p) => p.id === presetId) || PAGE_MARGIN_PRESETS[0];
  return {
    ...template,
    pageSetup: {
      ...template.pageSetup,
      margins: { ...preset.margins },
    },
  };
}

export function applyMultiPageHeaderFooterConfig(
  template: ReportCardTemplateConfig,
  patch: {
    headerText?: string;
    footerText?: string;
    showPageNumbers?: boolean;
    differentFirstPageHeaderFooter?: boolean;
    columnsCount?: 1 | 2 | 3;
  }
): ReportCardTemplateConfig {
  return {
    ...template,
    pageSetup: {
      ...template.pageSetup,
      ...(patch.headerText !== undefined ? { headerText: patch.headerText } : {}),
      ...(patch.footerText !== undefined ? { footerText: patch.footerText } : {}),
      ...(patch.showPageNumbers !== undefined
        ? { showPageNumbers: patch.showPageNumbers }
        : {}),
      ...(patch.differentFirstPageHeaderFooter !== undefined
        ? { differentFirstPageHeaderFooter: patch.differentFirstPageHeaderFooter }
        : {}),
      ...(patch.columnsCount !== undefined ? { columnsCount: patch.columnsCount } : {}),
    },
  };
}

/* ============================================================================
   3. PHASE 20 — PRE-PRINT QUALITY AUDIT & ONE-CLICK AUTO-FIXES
   ============================================================================ */

export type PrePrintAutoFixAction =
  | 'auto-fit'
  | 'fix-margins'
  | 'enable-page-numbers'
  | 'enable-verification-qr';

export interface PrePrintAuditIssue {
  id: string;
  severity: 'error' | 'warning' | 'pass';
  title: string;
  detail: string;
  autoFixAction?: PrePrintAutoFixAction;
  autoFixLabel?: string;
}

export interface PrePrintAuditReport {
  score: number;
  status: 'ready' | 'review' | 'action-needed';
  issues: PrePrintAuditIssue[];
}

export function auditTemplatePrePrintQuality(params: {
  template: ReportCardTemplateConfig;
  result?: ComputedStudentResult | null;
  examId?: string;
  examConfig?: ExamConfig;
}): PrePrintAuditReport {
  const { template, result, examId, examConfig } = params;
  const issues: PrePrintAuditIssue[] = [];

  // 1. Page fill & overflow check
  const subjectCount = result?.subjectDetails?.length || examConfig?.subjects?.length || 6;
  const readiness = analyzeTemplatePrintReadiness(template, subjectCount);
  if (readiness.status === 'overflow') {
    issues.push({
      id: 'overflow-risk',
      severity: 'error',
      title: `Page 1 overflow risk (${readiness.fillPercent}% full)`,
      detail: readiness.summary,
      autoFixAction: 'auto-fit',
      autoFixLabel: 'Auto-Fit to 1 Page',
    });
  } else if (readiness.status === 'tight') {
    issues.push({
      id: 'tight-fit',
      severity: 'warning',
      title: `Tight vertical fit (${readiness.fillPercent}% full)`,
      detail: 'Long student remarks could push footer content onto a second page.',
      autoFixAction: 'auto-fit',
      autoFixLabel: 'Compact Spacing',
    });
  } else {
    issues.push({
      id: 'fit-ok',
      severity: 'pass',
      title: `Clean A4 page balance (${readiness.fillPercent}% fill)`,
      detail: 'Margins and section spacing fit comfortably within printable bounds.',
    });
  }

  // 2. Safe printer margin check (>= 6mm)
  const m = template.pageSetup.margins;
  const minMargin = Math.min(m.topMm, m.rightMm, m.bottomMm, m.leftMm);
  if (minMargin < 6) {
    issues.push({
      id: 'margin-clip',
      severity: 'error',
      title: `Margin too narrow (${minMargin}mm)`,
      detail: 'Most office laser printers clip ink closer than 6mm from the paper edge.',
      autoFixAction: 'fix-margins',
      autoFixLabel: 'Set Safe 12mm Margins',
    });
  } else {
    issues.push({
      id: 'margins-ok',
      severity: 'pass',
      title: `Printer-safe margins (${m.topMm}/${m.rightMm}/${m.bottomMm}/${m.leftMm}mm)`,
      detail: 'All four edges clear standard A4 non-printable borders.',
    });
  }

  // 3. School letterhead completeness
  if (template.schoolHeader.visible !== false && !template.schoolHeader.schoolName.trim()) {
    issues.push({
      id: 'empty-school-name',
      severity: 'error',
      title: 'School name is blank',
      detail: 'Click the top letterhead on the page to enter your school title.',
    });
  }

  // 4. Unbound {{Token}} detection
  if (result && examId) {
    const tokenMap = buildMailMergeTokenMap({ result, examId, examConfig });
    const searchableStrings: string[] = [
      template.schoolHeader.schoolName,
      template.titleBlock.reportTitle,
      template.titleBlock.examHeadingTemplate,
      template.summaryAndRemarks.remarksValueTemplate,
      template.pageSetup.headerText || '',
      template.pageSetup.footerText || '',
      template.pageSetup.continuousDocumentHtml || '',
      ...(template.customBlocks || []).flatMap((b) => [
        b.contentTemplate || '',
        ...(b.tableRows || []).flatMap((r) => r.cells),
      ]),
    ];
    const unbound = new Set<string>();
    const tokenRegex = /\{\{([A-Za-z0-9_]+)\}\}/g;
    for (const chunk of searchableStrings) {
      let match: RegExpExecArray | null;
      while ((match = tokenRegex.exec(chunk)) !== null) {
        const rawTok = `{{${match[1]}}}`;
        if (tokenMap[rawTok] === undefined) {
          unbound.add(rawTok);
        }
      }
    }
    if (unbound.size > 0) {
      issues.push({
        id: 'unbound-tokens',
        severity: 'warning',
        title: `${unbound.size} unrecognized field tag${unbound.size > 1 ? 's' : ''}`,
        detail: `Check spelling of: ${Array.from(unbound).slice(0, 4).join(', ')}`,
      });
    } else {
      issues.push({
        id: 'tokens-ok',
        severity: 'pass',
        title: 'All live student fields resolved cleanly',
        detail: 'Zero broken or unrecognized mail-merge tags detected.',
      });
    }
  }

  // 5. Multi-page numbering & Verification QR advisory
  const isMultiPage =
    template.pageSetup.showPage2GradingAndSignatures ||
    (template.pageSetup.extraPages?.length || 0) > 0;
  if (isMultiPage && !template.pageSetup.showPageNumbers) {
    issues.push({
      id: 'missing-page-numbers',
      severity: 'warning',
      title: 'Multi-page template without page numbers',
      detail: 'Enable Page X of Y in the footer so printed sheets stay ordered.',
      autoFixAction: 'enable-page-numbers',
      autoFixLabel: 'Add Page Numbers',
    });
  }

  if (!template.pageSetup.verificationQr?.enabled) {
    issues.push({
      id: 'qr-optional',
      severity: 'warning',
      title: 'Verification QR code is off',
      detail: 'Optional: add a crisp tamper-evident QR code for parent verification.',
      autoFixAction: 'enable-verification-qr',
      autoFixLabel: 'Enable QR Code',
    });
  }

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;
  const score = Math.max(40, 100 - errorCount * 24 - warningCount * 8);
  const status: PrePrintAuditReport['status'] =
    errorCount > 0 ? 'action-needed' : warningCount > 0 ? 'review' : 'ready';

  return { score, status, issues };
}

export function applyPrePrintAutoFix(
  template: ReportCardTemplateConfig,
  action: PrePrintAutoFixAction
): ReportCardTemplateConfig {
  if (action === 'auto-fit') {
    return autoFitTemplateToOnePage(template);
  }
  if (action === 'fix-margins') {
    return {
      ...template,
      pageSetup: {
        ...template.pageSetup,
        margins: { topMm: 12, rightMm: 12, bottomMm: 12, leftMm: 12 },
      },
    };
  }
  if (action === 'enable-page-numbers') {
    return {
      ...template,
      pageSetup: {
        ...template.pageSetup,
        showPageNumbers: true,
      },
    };
  }
  if (action === 'enable-verification-qr') {
    return {
      ...template,
      pageSetup: {
        ...template.pageSetup,
        verificationQr: {
          enabled: true,
          placement: template.pageSetup.verificationQr?.placement || 'page1BottomRight',
          sizePx: template.pageSetup.verificationQr?.sizePx ?? 60,
          caption:
            template.pageSetup.verificationQr?.caption ||
            'Scan to Verify · {{Verification_Code}}',
        },
      },
    };
  }
  return template;
}

/* ============================================================================
   4. PHASE 23 — RAPID CLASS BATCH OVERFLOW GUARD
   ============================================================================ */

export interface BatchOverflowStudentItem {
  studentId: string;
  rollNo: string;
  studentName: string;
  risk: 'overflow' | 'warning';
  reasons: string[];
  estimatedFillPct: number;
}

export interface BatchClassOverflowScanResult {
  totalStudents: number;
  safeCount: number;
  warningCount: number;
  overflowCount: number;
  flagged: BatchOverflowStudentItem[];
}

export function scanClassBatchOverflowRisk(params: {
  template: ReportCardTemplateConfig;
  results: ComputedStudentResult[];
  examConfig?: ExamConfig;
}): BatchClassOverflowScanResult {
  const { template, results, examConfig } = params;

  let safeCount = 0;
  let warningCount = 0;
  let overflowCount = 0;
  const flagged: BatchOverflowStudentItem[] = [];

  for (const res of results) {
    const subjectCount = res.subjectDetails?.length || examConfig?.subjects?.length || 6;
    const base = analyzeTemplatePrintReadiness(template, subjectCount);
    const reasons: string[] = [];
    let extraPct = 0;

    const remarkLen = (res.student.customRemarks || '').trim().length;
    if (remarkLen > 220) {
      extraPct += 14;
      reasons.push(`Long teacher remark (${remarkLen} chars)`);
    } else if (remarkLen > 140) {
      extraPct += 7;
      reasons.push(`Multi-line remark (${remarkLen} chars)`);
    }

    const nameLen = (res.student.name || '').trim().length;
    if (nameLen > 32) {
      extraPct += 4;
      reasons.push(`Long student name (${nameLen} chars)`);
    }

    const fatherLen = (res.student.fatherName || '').trim().length;
    const motherLen = (res.student.motherName || '').trim().length;
    if (Math.max(fatherLen, motherLen) > 34) {
      extraPct += 4;
      reasons.push('Long parent name may wrap table row');
    }

    const estimatedFillPct = Math.min(140, base.fillPercent + extraPct);
    if (estimatedFillPct >= 100) {
      overflowCount += 1;
      if (reasons.length === 0) reasons.push('Template content exceeds Page 1 height');
      flagged.push({
        studentId: res.student.id,
        rollNo: String(res.student.rollNo),
        studentName: res.student.name,
        risk: 'overflow',
        reasons,
        estimatedFillPct,
      });
    } else if (estimatedFillPct >= 90 || reasons.length > 0) {
      warningCount += 1;
      if (reasons.length === 0) reasons.push('Tight bottom margin (>90% page height)');
      flagged.push({
        studentId: res.student.id,
        rollNo: String(res.student.rollNo),
        studentName: res.student.name,
        risk: 'warning',
        reasons,
        estimatedFillPct,
      });
    } else {
      safeCount += 1;
    }
  }

  flagged.sort((a, b) => b.estimatedFillPct - a.estimatedFillPct);

  return {
    totalStudents: results.length,
    safeCount,
    warningCount,
    overflowCount,
    flagged,
  };
}

/* ============================================================================
   5. PHASE 24 — MODERN CLEAN STARTER GALLERY & VERSION SNAPSHOTS
   ============================================================================ */

export type ModernCleanStarterId =
  | 'pt-slate-indigo'
  | 'term-sage-editorial'
  | 'annual-royal-navy'
  | 'primary-warm-sand'
  | 'senior-editorial-mono';

export interface ModernCleanStarterMeta {
  id: ModernCleanStarterId;
  name: string;
  category: string;
  description: string;
  themeId: ModernSoftAccentThemeId;
  fontId: EditorialFontPairingId;
  letterheadId: ModernLetterheadPresetId;
  frameId: ModernPageFramePresetId;
  accentHex: string;
  washHex: string;
  includeCoScholastic: boolean;
  includePerformanceBars: boolean;
  includeSoftHighlights: boolean;
}

export const MODERN_CLEAN_STARTER_GALLERY: ModernCleanStarterMeta[] = [
  {
    id: 'pt-slate-indigo',
    name: 'Modern Periodic Test',
    category: 'Periodic Test · 1 Page',
    description: 'Airy Slate Indigo letterhead, tabular marks with soft tints & clean 3-column signatures',
    themeId: 'slate-indigo',
    fontId: 'modern-academic',
    letterheadId: 'split-left-logo',
    frameId: 'hairline-slate',
    accentHex: '#3730A3',
    washHex: '#EEF2FF',
    includeCoScholastic: false,
    includePerformanceBars: true,
    includeSoftHighlights: true,
  },
  {
    id: 'term-sage-editorial',
    name: 'Term Academic Editorial',
    category: 'Term / SA · Complete',
    description: 'Calm Sage Emerald tinted header band, marks + Co-Scholastic table & verification QR',
    themeId: 'sage-emerald',
    fontId: 'clean-contemporary',
    letterheadId: 'soft-accent-band',
    frameId: 'hairline-slate',
    accentHex: '#0F766E',
    washHex: '#F0FDFA',
    includeCoScholastic: true,
    includePerformanceBars: true,
    includeSoftHighlights: true,
  },
  {
    id: 'annual-royal-navy',
    name: 'Annual Progress Transcript',
    category: 'Annual · Institutional',
    description: 'Royal Navy centered crest, classic double frame, full CBSE 8-point grading scale',
    themeId: 'royal-navy',
    fontId: 'refined-heritage',
    letterheadId: 'centered-crest',
    frameId: 'double-academic',
    accentHex: '#1E3A5F',
    washHex: '#F1F5F9',
    includeCoScholastic: true,
    includePerformanceBars: false,
    includeSoftHighlights: true,
  },
  {
    id: 'primary-warm-sand',
    name: 'Pre-Primary Warm Sand',
    category: 'Primary · Friendly Clean',
    description: 'Gentle Warm Sand palette, circular photo frame, 5-point scale & holistic remarks',
    themeId: 'warm-sand',
    fontId: 'clean-contemporary',
    letterheadId: 'soft-accent-band',
    frameId: 'soft-accent-frame',
    accentHex: '#92400E',
    washHex: '#FAF7F2',
    includeCoScholastic: true,
    includePerformanceBars: true,
    includeSoftHighlights: true,
  },
  {
    id: 'senior-editorial-mono',
    name: 'Senior Secondary Minimal',
    category: 'Classes IX–XII · Minimal',
    description: 'Swiss monochrome ink, hairline rules, performance bars & crisp scannable verification',
    themeId: 'editorial-mono',
    fontId: 'swiss-editorial',
    letterheadId: 'editorial-minimal',
    frameId: 'none',
    accentHex: '#111827',
    washHex: '#F3F4F6',
    includeCoScholastic: false,
    includePerformanceBars: true,
    includeSoftHighlights: false,
  },
];

export function buildModernCleanStarterTemplate(
  starterId: ModernCleanStarterId,
  existingSchoolHeader?: Partial<ReportCardTemplateConfig['schoolHeader']>
): ReportCardTemplateConfig {
  const meta =
    MODERN_CLEAN_STARTER_GALLERY.find((s) => s.id === starterId) ||
    MODERN_CLEAN_STARTER_GALLERY[0];

  let tpl = createOfficialSvaReportCardTemplate();
  tpl = {
    ...tpl,
    id: `modern-${meta.id}-${Date.now()}`,
    name: meta.name,
    description: meta.description,
    updatedAt: Date.now(),
    schoolHeader: {
      ...tpl.schoolHeader,
      ...(existingSchoolHeader?.schoolName ? { schoolName: existingSchoolHeader.schoolName } : {}),
      ...(existingSchoolHeader?.affiliationLine
        ? { affiliationLine: existingSchoolHeader.affiliationLine }
        : {}),
      ...(existingSchoolHeader?.addressLine ? { addressLine: existingSchoolHeader.addressLine } : {}),
      ...(existingSchoolHeader?.emailLine ? { emailLine: existingSchoolHeader.emailLine } : {}),
      ...(existingSchoolHeader?.logoUrl ? { logoUrl: existingSchoolHeader.logoUrl } : {}),
    },
  };

  tpl = applyModernSoftAccentTheme(tpl, meta.themeId);
  tpl = applyEditorialFontPairing(tpl, meta.fontId);
  tpl = applyModernLetterheadPreset(tpl, meta.letterheadId);
  tpl = applyModernPageFramePreset(tpl, meta.frameId);
  tpl = applyGradingLegendPreset(
    tpl,
    meta.id === 'primary-warm-sand' ? 'cbse-5-point-primary' : 'cbse-8-point'
  );

  const customBlocks = [...(tpl.customBlocks || [])];
  if (meta.includeCoScholastic) {
    customBlocks.push(createCoScholasticTableBlock(1, meta.washHex, meta.accentHex));
  }
  customBlocks.push(createModernSignatureStripBlock(1, '3-col-academic', '#94A3B8'));

  return {
    ...tpl,
    pageSetup: {
      ...tpl.pageSetup,
      showPage2GradingAndSignatures: meta.id === 'annual-royal-navy',
      margins: { topMm: 14, rightMm: 14, bottomMm: 14, leftMm: 14 },
      verificationQr: {
        enabled: meta.id !== 'primary-warm-sand',
        placement: 'page1BottomRight',
        sizePx: 58,
        caption: 'Scan to Verify · {{Verification_Code}}',
      },
    },
    subjectsTable: {
      ...tpl.subjectsTable,
      softGradeHighlights: meta.includeSoftHighlights,
      showPerformanceBars: meta.includePerformanceBars,
    },
    customBlocks,
  };
}

export interface TemplateVersionSnapshot {
  id: string;
  label: string;
  createdAt: string;
  template: ReportCardTemplateConfig;
}

const SNAPSHOT_KEY_PREFIX = 'sva_rc_version_snapshots_v1:';
const MAX_SNAPSHOTS_PER_TEMPLATE = 12;

export function listTemplateVersionSnapshots(templateId: string): TemplateVersionSnapshot[] {
  if (typeof window === 'undefined' || !templateId) return [];
  try {
    const raw = window.localStorage.getItem(`${SNAPSHOT_KEY_PREFIX}${templateId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveTemplateVersionSnapshot(
  template: ReportCardTemplateConfig,
  label?: string
): TemplateVersionSnapshot[] {
  if (typeof window === 'undefined' || !template?.id) return [];
  const existing = listTemplateVersionSnapshots(template.id);
  const now = new Date();
  const snap: TemplateVersionSnapshot = {
    id: `snap-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    label:
      label?.trim() ||
      `Checkpoint · ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
    createdAt: now.toISOString(),
    template: JSON.parse(JSON.stringify(template)),
  };
  const next = [snap, ...existing].slice(0, MAX_SNAPSHOTS_PER_TEMPLATE);
  try {
    window.localStorage.setItem(`${SNAPSHOT_KEY_PREFIX}${template.id}`, JSON.stringify(next));
  } catch {
    // Fallback if storage is tight: keep latest 4 snapshots
    try {
      window.localStorage.setItem(
        `${SNAPSHOT_KEY_PREFIX}${template.id}`,
        JSON.stringify(next.slice(0, 4))
      );
    } catch {
      // Ignore quota failure gracefully
    }
  }
  return next;
}

export function deleteTemplateVersionSnapshot(
  templateId: string,
  snapshotId: string
): TemplateVersionSnapshot[] {
  if (typeof window === 'undefined' || !templateId) return [];
  const next = listTemplateVersionSnapshots(templateId).filter((s) => s.id !== snapshotId);
  try {
    window.localStorage.setItem(`${SNAPSHOT_KEY_PREFIX}${templateId}`, JSON.stringify(next));
  } catch {
    // Ignore storage error
  }
  return next;
}
