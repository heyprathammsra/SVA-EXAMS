import { describe, expect, it } from 'bun:test';
import {
  applyRemarksOptionsToTemplate,
  createCatalogReportCardTemplate,
  getCatalogVisualStyle,
  REPORT_CARD_CATALOG_50,
  REPORT_CARD_CATALOG_CATEGORIES,
  type ReportCardRemarksOption,
} from './report-card-catalog-50';
import { sanitizeReportCardTemplate } from './report-card-template';

describe('65 Curated Report Card Templates Catalog', () => {
  it('contains exactly 65 unique, ranked templates across all 8 categories', () => {
    expect(REPORT_CARD_CATALOG_50.length).toBe(65);

    const ids = new Set(REPORT_CARD_CATALOG_50.map((item) => item.id));
    expect(ids.size).toBe(65);

    const names = new Set(REPORT_CARD_CATALOG_50.map((item) => item.name));
    expect(names.size).toBe(65);

    const ranks = REPORT_CARD_CATALOG_50.map((item) => item.rank).sort((a, b) => a - b);
    expect(ranks[0]).toBe(1);
    expect(ranks[64]).toBe(65);
    expect(new Set(ranks).size).toBe(65);

    const validCategories = new Set(REPORT_CARD_CATALOG_CATEGORIES.map((c) => c.id));
    expect(validCategories.size).toBe(8);

    const categoryCounts = new Map<string, number>();
    for (const item of REPORT_CARD_CATALOG_50) {
      expect(validCategories.has(item.category)).toBe(true);
      expect(item.summary.trim().length).toBeGreaterThan(15);
      expect(item.origin.trim().length).toBeGreaterThan(2);
      expect(item.reportTitle.trim().length).toBeGreaterThan(3);
      categoryCounts.set(item.category, (categoryCounts.get(item.category) || 0) + 1);
    }

    for (const cat of REPORT_CARD_CATALOG_CATEGORIES) {
      expect(categoryCounts.get(cat.id) || 0).toBeGreaterThanOrEqual(4);
    }
  });

  it('builds valid, sanitized ReportCardTemplateConfig objects for every single one of the 65 templates', () => {
    const seenLayoutStyles = new Set<string>();
    for (const spec of REPORT_CARD_CATALOG_50) {
      const visual = getCatalogVisualStyle(spec);
      const built = createCatalogReportCardTemplate(spec.id, {
        includeSubjectRemarks: true,
        includeClassTeacherRemarks: true,
        logoUrl: '/school_logo.png',
      });

      const sanitized = sanitizeReportCardTemplate(built);
      expect(sanitized.name).toBe(spec.name);
      expect(sanitized.pageSetup.paperSize).toBe(spec.paperSize || 'A4');
      expect(sanitized.pageSetup.orientation).toBe(spec.orientation || 'portrait');
      expect(sanitized.pageSetup.canvaLayoutStyle).toBe(visual.layoutStyle);
      expect(sanitized.pageSetup.canvaSecondaryColor).toBe(visual.secondaryColor);
      expect(sanitized.typography.schoolNameColor).toBe(spec.accentColor);
      expect(sanitized.subjectsTable.showRemarks).toBe(true);
      expect(sanitized.subjectsTable.showSlNo).toBe(false);
      expect(sanitized.subjectsTable.columnHeaders.subjectName).toBe('Subject');
      expect(sanitized.studentTable.fields.studentNameLabel).toBe('Student:');
      expect(sanitized.summaryAndRemarks.totalLabel).toBe('Total:');
      expect(sanitized.summaryAndRemarks.showRemarksTable).toBe(true);
      expect(sanitized.page2.leftSignatureBottom).toBe('Class Teacher');
      expect(sanitized.page2.centerSignatureBottom).toBe('Principal');
      expect(sanitized.page2.rightSignatureBottom).toBe('Parent');
      expect(sanitized.pageSetup.canvaLayoutStyle).not.toBe('classic');
      expect(Array.isArray(sanitized.customBlocks)).toBe(true);
      expect(sanitized.customBlocks.some((b) => b.id.endsWith('-signatures') || b.id.endsWith('-honors'))).toBe(false);
      seenLayoutStyles.add(visual.layoutStyle);
    }
    expect(seenLayoutStyles.size).toBeGreaterThanOrEqual(12);
  });

  it('honors all 4 Subject Remarks and Class Teacher Remarks combinations accurately', () => {
    const combos: ReportCardRemarksOption[] = [
      { includeSubjectRemarks: true, includeClassTeacherRemarks: true },
      { includeSubjectRemarks: false, includeClassTeacherRemarks: true },
      { includeSubjectRemarks: true, includeClassTeacherRemarks: false },
      { includeSubjectRemarks: false, includeClassTeacherRemarks: false },
    ];

    const sampleIds = [
      REPORT_CARD_CATALOG_50[0].id,
      REPORT_CARD_CATALOG_50[12].id,
      REPORT_CARD_CATALOG_50[25].id,
      REPORT_CARD_CATALOG_50[50].id,
      REPORT_CARD_CATALOG_50[64].id,
    ];

    for (const id of sampleIds) {
      for (const combo of combos) {
        const tpl = createCatalogReportCardTemplate(id, combo);
        expect(tpl.subjectsTable.showRemarks).toBe(combo.includeSubjectRemarks);
        expect(tpl.summaryAndRemarks.showRemarksTable).toBe(combo.includeClassTeacherRemarks);
        if (combo.includeSubjectRemarks) {
          expect(tpl.subjectsTable.columnHeaders.remarks.trim().length).toBeGreaterThan(0);
        }
        if (combo.includeClassTeacherRemarks) {
          expect(tpl.summaryAndRemarks.remarksLabel.trim().length).toBeGreaterThan(0);
        }
      }
    }
  });

  it('updates remarks toggles cleanly on an existing template via applyRemarksOptionsToTemplate', () => {
    const base = createCatalogReportCardTemplate(REPORT_CARD_CATALOG_50[0].id, {
      includeSubjectRemarks: true,
      includeClassTeacherRemarks: true,
    });

    const withoutAny = applyRemarksOptionsToTemplate(base, {
      includeSubjectRemarks: false,
      includeClassTeacherRemarks: false,
    });
    expect(withoutAny.subjectsTable.showRemarks).toBe(false);
    expect(withoutAny.summaryAndRemarks.showRemarksTable).toBe(false);
    // Original object remains unmutated
    expect(base.subjectsTable.showRemarks).toBe(true);
    expect(base.summaryAndRemarks.showRemarksTable).toBe(true);

    const subjectOnly = applyRemarksOptionsToTemplate(withoutAny, {
      includeSubjectRemarks: true,
      includeClassTeacherRemarks: false,
    });
    expect(subjectOnly.subjectsTable.showRemarks).toBe(true);
    expect(subjectOnly.summaryAndRemarks.showRemarksTable).toBe(false);

    const classTeacherOnly = applyRemarksOptionsToTemplate(subjectOnly, {
      includeSubjectRemarks: false,
      includeClassTeacherRemarks: true,
    });
    expect(classTeacherOnly.subjectsTable.showRemarks).toBe(false);
    expect(classTeacherOnly.summaryAndRemarks.showRemarksTable).toBe(true);
  });

  it('falls back safely to the first catalog template when given an unknown template id', () => {
    const fallback = createCatalogReportCardTemplate('non-existent-template-id', {
      includeSubjectRemarks: false,
      includeClassTeacherRemarks: true,
    });
    expect(fallback.name).toContain(REPORT_CARD_CATALOG_50[0].name);
    expect(fallback.subjectsTable.showRemarks).toBe(false);
    expect(fallback.summaryAndRemarks.showRemarksTable).toBe(true);
  });

  it('produces clean studio defaults for modern templates while preserving double-border framing and compact add-ons', () => {
    const linear = createCatalogReportCardTemplate('cat-51-linear-minimal-white', {
      includeSubjectRemarks: true,
      includeClassTeacherRemarks: true,
    });
    expect(linear.pageSetup.canvaLayoutStyle).toBe('sleek-pill-bar');
    expect(linear.schoolHeader.alignment).toBe('left');
    expect(linear.schoolHeader.emailLine).toBe('');
    expect(linear.titleBlock.alignment).toBe('left');
    expect(linear.subjectsTable.showSlNo).toBe(false);
    expect(linear.subjectsTable.columnHeaders.subjectName).toBe('Subject');
    expect(linear.subjectsTable.columnHeaders.obtainedMarks).toBe('Marks');
    expect(linear.studentTable.fields.studentNameLabel).toBe('Student:');
    expect(linear.summaryAndRemarks.totalLabel).toBe('Total:');
    expect(linear.page2.showSignatures).toBe(true);
    expect(linear.page2.leftSignatureBottom).toBe('Class Teacher');
    expect(linear.page2.centerSignatureBottom).toBe('Principal');
    expect(linear.page2.rightSignatureBottom).toBe('Parent');
    expect(linear.customBlocks.some((b) => b.id.endsWith('-signatures'))).toBe(false);

    const classic = createCatalogReportCardTemplate('cat-01-cbse-classic-double', {
      includeSubjectRemarks: true,
      includeClassTeacherRemarks: true,
    });
    expect(classic.pageSetup.canvaLayoutStyle).toBe('ribbon-shield');
    expect(classic.titleBlock.badgeBanner).toBe(true);
    expect(classic.schoolHeader.alignment).toBe('center');
    expect(classic.titleBlock.alignment).toBe('center');
    expect(classic.subjectsTable.borderStyle).toBe('double');
    expect(classic.studentTable.borderStyle).toBe('double');

    const royal = createCatalogReportCardTemplate('cat-24-royal-gold-certificate');
    expect(royal.pageSetup.canvaLayoutStyle).toBe('heritage-gold');
    expect(royal.titleBlock.badgeBanner).toBe(true);
    expect(royal.customBlocks.some((b) => b.id.endsWith('-honors'))).toBe(false);

    const nep = createCatalogReportCardTemplate('cat-02-nep-2020-hpc');
    expect(nep.customBlocks.every((b) => b.kind === 'banner')).toBe(true);
  });
});

