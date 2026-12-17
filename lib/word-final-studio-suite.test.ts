import { describe, expect, it } from 'bun:test';
import JSZip from 'jszip';
import {
  createOfficialSvaReportCardTemplate,
  sanitizeReportCardTemplate,
} from './report-card-template';
import type { ComputedStudentResult } from './report-card-types';
import {
  applyMultiPageHeaderFooterConfig,
  applyPageMarginPreset,
  applyPrePrintAutoFix,
  auditTemplatePrePrintQuality,
  buildModernCleanStarterTemplate,
  buildSubjectPerformanceBarsData,
  MODERN_CLEAN_STARTER_GALLERY,
  PAGE_MARGIN_PRESETS,
  scanClassBatchOverflowRisk,
} from './word-final-studio-suite';
import { exportSchoolDocumentToDocxBlob } from './word-docx-ooxml';

function makeMockResult(
  id: string,
  rollNo: string,
  name: string,
  remark = 'Consistent academic performance.'
): ComputedStudentResult {
  return {
    student: {
      id,
      rollNo,
      admissionNo: `ADM-${rollNo}`,
      name,
      class: 'Class 6',
      section: 'Sparkle',
      fatherName: 'Rajesh Sharma',
      motherName: 'Meena Sharma',
      dob: '2014-05-12',
      attendance: '92/100',
      marks: { English: 94, Mathematics: 76, Science: 34, Hindi: 'AB' },
      customRemarks: remark,
      coScholastic: {
        workEd: 'A',
        artEd: 'A',
        healthPe: 'A',
        discipline: 'A',
      },
    },
    subjectDetails: [
      { name: 'English', maxMarks: 100, passMarks: 33, obtained: 94, grade: 'A1', status: 'PASS' },
      { name: 'Mathematics', maxMarks: 100, passMarks: 33, obtained: 76, grade: 'B1', status: 'PASS' },
      { name: 'Science', maxMarks: 100, passMarks: 33, obtained: 34, grade: 'D', status: 'PASS' },
      { name: 'Hindi', maxMarks: 100, passMarks: 33, obtained: 'AB', grade: 'AB', status: 'ABSENT' },
    ],
    totalObtained: 204,
    totalMax: 400,
    percentage: 51,
    grade: 'C1',
    status: 'PASS',
    rank: 5,
  };
}

describe('Phases 16–24 Final Studio Suite', () => {
  it('Phase 16: computes print-safe visual performance bars with distinction & attention tints', () => {
    const result = makeMockResult('s1', '01', 'Aarav Patil');
    const bars = buildSubjectPerformanceBarsData(result, '#3730A3');
    expect(bars.length).toBe(4);
    expect(bars[0].percent).toBe(94);
    expect(bars[0].barColorHex).toBe('#059669'); // >=90% distinction green
    expect(bars[1].percent).toBe(76);
    expect(bars[1].barColorHex).toBe('#3730A3'); // soft theme accent
    expect(bars[2].percent).toBe(34);
    expect(bars[2].barColorHex).toBe('#D97706'); // <40% attention amber
    expect(bars[3].obtainedLabel).toBe('AB');
    expect(bars[3].percent).toBe(0);
  });

  it('Phase 16: preserves showPerformanceBars through template sanitization', () => {
    const tpl = createOfficialSvaReportCardTemplate();
    const withBars = sanitizeReportCardTemplate({
      ...tpl,
      subjectsTable: { ...tpl.subjectsTable, showPerformanceBars: true },
    });
    expect(withBars.subjectsTable.showPerformanceBars).toBe(true);
  });

  it('Phases 17–18: applies page margin presets and multi-page header/footer controls', () => {
    const base = createOfficialSvaReportCardTemplate();
    expect(PAGE_MARGIN_PRESETS.length).toBe(4);
    const airy = applyPageMarginPreset(base, 'modern-airy');
    expect(airy.pageSetup.margins.leftMm).toBe(18);
    expect(airy.pageSetup.margins.topMm).toBe(18);

    const configured = applyMultiPageHeaderFooterConfig(airy, {
      headerText: 'SVA · {{Student_Name}}',
      footerText: 'Official Transcript',
      showPageNumbers: true,
      differentFirstPageHeaderFooter: true,
      columnsCount: 2,
    });
    expect(configured.pageSetup.headerText).toBe('SVA · {{Student_Name}}');
    expect(configured.pageSetup.showPageNumbers).toBe(true);
    expect(configured.pageSetup.differentFirstPageHeaderFooter).toBe(true);
    expect(configured.pageSetup.columnsCount).toBe(2);
  });

  it('Phase 20: Pre-Print Quality Audit detects unsafe margins & fixes them in 1 click', () => {
    const base = createOfficialSvaReportCardTemplate();
    const risky = {
      ...base,
      pageSetup: {
        ...base.pageSetup,
        margins: { topMm: 3, rightMm: 3, bottomMm: 3, leftMm: 3 },
        showPage2GradingAndSignatures: true,
        showPageNumbers: false,
      },
    };
    const report = auditTemplatePrePrintQuality({
      template: risky,
      result: makeMockResult('s1', '01', 'Ananya Deshmukh'),
      examId: 'PT-1',
    });
    expect(report.score).toBeLessThan(100);
    expect(report.issues.some((i) => i.autoFixAction === 'fix-margins')).toBe(true);
    expect(report.issues.some((i) => i.autoFixAction === 'enable-page-numbers')).toBe(true);

    const fixedMargins = applyPrePrintAutoFix(risky, 'fix-margins');
    expect(fixedMargins.pageSetup.margins.leftMm).toBeGreaterThanOrEqual(12);
    const fixedPages = applyPrePrintAutoFix(fixedMargins, 'enable-page-numbers');
    expect(fixedPages.pageSetup.showPageNumbers).toBe(true);
  });

  it('Phase 22: OOXML .docx export preserves modern horizontal & header-accent table borders', async () => {
    const blob = await exportSchoolDocumentToDocxBlob({
      htmlContent:
        '<table data-border-style="modern-horizontal"><thead><tr><th style="background-color:#EEF2FF; text-align:center;">Subject</th><th style="background-color:#EEF2FF; vertical-align:middle;">Marks</th></tr></thead><tbody><tr><td>English</td><td>94</td></tr></tbody></table>',
      pageSetup: {
        paperSize: 'A4',
        orientation: 'portrait',
        margins: { topMm: 14, rightMm: 14, bottomMm: 14, leftMm: 14 },
        bodyFont: 'Plus Jakarta Sans',
        bodySizePx: 13,
        headerText: 'SVA Report',
        footerText: 'Verified',
        showPageNumbers: true,
      },
    });
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const docXml = await zip.file('word/document.xml')?.async('string');
    expect(docXml).toBeTruthy();
    expect(docXml).toContain('<w:tblBorders>');
    expect(docXml).toContain('<w:left w:val="none"');
    expect(docXml).toContain('<w:insideV w:val="none"');
    expect(docXml).toContain('w:fill="EEF2FF"');
    expect(docXml).toContain('<w:vAlign w:val="center"/>');
  });

  it('Phase 23: Class Batch Overflow Guard flags long names & remarks across students', () => {
    const tpl = createOfficialSvaReportCardTemplate();
    const results = [
      makeMockResult('s1', '01', 'Riya Joshi', 'Excellent work.'),
      makeMockResult(
        's2',
        '02',
        'Prabhakar Venkatasubramanian Krishnamurthy',
        'Outstanding progress across STEM, literary debates, classical music, and collaborative leadership initiatives throughout both terms with exemplary discipline and peer mentoring.'
      ),
    ];
    const scan = scanClassBatchOverflowRisk({ template: tpl, results });
    expect(scan.totalStudents).toBe(2);
    expect(scan.flagged.length).toBeGreaterThanOrEqual(1);
    expect(scan.flagged[0].studentId).toBe('s2');
  });

  it('Phase 24: builds all 5 modern clean soft-accent starter templates preserving school header', () => {
    expect(MODERN_CLEAN_STARTER_GALLERY.length).toBe(5);
    for (const meta of MODERN_CLEAN_STARTER_GALLERY) {
      const built = buildModernCleanStarterTemplate(meta.id, {
        schoolName: 'SHREE VIDYA ACADEMY',
        logoUrl: '/assets/crest.png',
      });
      expect(built.schoolHeader.schoolName).toBe('SHREE VIDYA ACADEMY');
      expect(built.schoolHeader.logoUrl).toBe('/assets/crest.png');
      expect(built.subjectsTable.showPerformanceBars).toBe(meta.includePerformanceBars);
      expect((built.customBlocks || []).length).toBeGreaterThanOrEqual(1);
    }
  });
});
