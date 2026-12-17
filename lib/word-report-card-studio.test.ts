import { describe, expect, test } from 'bun:test';
import {
  createOfficialSvaReportCardTemplate,
  createCustomGridTableBlock,
  sanitizeReportCardTemplate,
} from './report-card-template';
import { searchMergeFieldCatalog } from './tiptap-merge-chip';
import {
  applyGradingLegendPreset,
  applyModernLetterheadPreset,
  applyModernPageFramePreset,
  applyStudentPhotoFramePreset,
  createCoScholasticTableBlock,
  createGradingLegendBlock,
  createHairlineDividerBlock,
  createModernSignatureStripBlock,
  evaluateAllTableFormulasInBlock,
  evaluateEnhancedTableFormula,
  getSoftPerformanceHighlight,
  toggleSubjectsTableColumn,
} from './word-report-card-studio';

describe('Phase 11: Modern School Letterhead & Student Photo Presets', () => {
  test('applyModernLetterheadPreset switches layouts cleanly and survives sanitization', () => {
    const base = createOfficialSvaReportCardTemplate();
    const split = applyModernLetterheadPreset(base, 'split-left-logo');
    expect(split.schoolHeader.letterheadPreset).toBe('split-left-logo');
    expect(split.schoolHeader.alignment).toBe('left');

    const band = applyModernLetterheadPreset(base, 'soft-accent-band');
    expect(band.schoolHeader.letterheadPreset).toBe('soft-accent-band');
    expect(band.titleBlock.badgeBanner).toBe(true);

    const sanitized = sanitizeReportCardTemplate(band);
    expect(sanitized.schoolHeader.letterheadPreset).toBe('soft-accent-band');

    const withPhoto = applyStudentPhotoFramePreset(sanitized, 'circle', true);
    expect(withPhoto.schoolHeader.showStudentPhotoBox).toBe(true);
    expect(withPhoto.schoolHeader.studentPhotoShape).toBe('circle');
  });
});

describe('Phase 12: Subtle Page Frames, Hairline Dividers & Signature Strips', () => {
  test('applyModernPageFramePreset configures hairline, soft-accent, double & none frames', () => {
    const base = createOfficialSvaReportCardTemplate();
    const slate = applyModernPageFramePreset(base, 'hairline-slate');
    expect(slate.pageSetup.pageBorderStyle).toBe('single');
    expect(slate.pageSetup.pageBorderColor).toBe('#CBD5E1');

    const dbl = applyModernPageFramePreset(base, 'double-academic');
    expect(dbl.pageSetup.pageBorderStyle).toBe('double');

    const open = applyModernPageFramePreset(dbl, 'none');
    expect(open.pageSetup.pageBorderStyle).toBe('none');
  });

  test('createModernSignatureStripBlock & createHairlineDividerBlock build valid print blocks', () => {
    const sig3 = createModernSignatureStripBlock(1, '3-col-academic');
    expect(sig3.tableRows?.length).toBe(2);
    expect(sig3.tableRows?.[1].cells).toEqual(['Class Teacher', 'Parent / Guardian', 'Principal']);
    expect(sig3.tableCellMeta?.['0:0']?.borders?.bottom?.style).toBe('solid');
    expect(sig3.tableCellMeta?.['0:0']?.borders?.top?.style).toBe('none');

    const sig4 = createModernSignatureStripBlock(1, '4-col-with-parent');
    expect(sig4.tableRows?.[1].cells.length).toBe(4);

    const rule = createHairlineDividerBlock(1, 'accent-rule', '#0F766E');
    expect(rule.kind).toBe('divider');
    expect(rule.borderColor).toBe('#0F766E');
  });
});

describe('Phase 13: Searchable Live Merge Field Catalog', () => {
  test('searchMergeFieldCatalog filters by query and category including Co-Scholastic', () => {
    const coSchol = searchMergeFieldCatalog('', 'Co-Scholastic');
    expect(coSchol.length).toBe(4);
    expect(coSchol.some((f) => f.key === 'CoScholastic_Discipline')).toBe(true);

    const pctMatches = searchMergeFieldCatalog('percent');
    expect(pctMatches.some((f) => f.key === 'Percentage')).toBe(true);
  });
});

describe('Phase 14: Dynamic Exam Marks & Co-Scholastic Builder', () => {
  test('toggleSubjectsTableColumn toggles columns and soft highlights cleanly', () => {
    const base = createOfficialSvaReportCardTemplate();
    const toggled = toggleSubjectsTableColumn(base, 'softGradeHighlights');
    expect(toggled.subjectsTable.softGradeHighlights).toBe(true);
    expect(sanitizeReportCardTemplate(toggled).subjectsTable.softGradeHighlights).toBe(true);

    const noRemarks = toggleSubjectsTableColumn(toggled, 'showRemarks');
    expect(noRemarks.subjectsTable.showRemarks).toBe(!base.subjectsTable.showRemarks);
  });

  test('createCoScholasticTableBlock wires live Co-Scholastic tokens', () => {
    const blk = createCoScholasticTableBlock(1, '#F0FDFA', '#134E4A');
    expect(blk.tableRows?.length).toBe(5);
    expect(blk.tableRows?.[1].cells[1]).toBe('{{CoScholastic_WorkEd}}');
    expect(blk.tableRows?.[4].cells[1]).toBe('{{CoScholastic_Discipline}}');
  });
});

describe('Phase 15: Live Table Formulas, Grading Legends & Soft Highlights', () => {
  test('evaluateEnhancedTableFormula computes SUM, AVERAGE, MAX, MIN, COUNT & PERCENT', () => {
    const rows = [
      ['Subject', 'Max', 'Obtained', 'Percent'],
      ['Maths', '100', '94', '=PERCENT(LEFT)'],
      ['Science', '100', '86', '=PERCENT(LEFT)'],
      ['Total', '=SUM(ABOVE)', '=SUM(ABOVE)', '=AVERAGE(ABOVE)'],
    ];

    expect(evaluateEnhancedTableFormula('=PERCENT(LEFT)', rows, 1, 3)).toBe('94.0%');
    expect(evaluateEnhancedTableFormula('=SUM(ABOVE)', rows, 3, 2)).toBe('180');
    expect(evaluateEnhancedTableFormula('=MAX(ABOVE)', rows, 3, 2)).toBe('94');
    expect(evaluateEnhancedTableFormula('=MIN(ABOVE)', rows, 3, 2)).toBe('86');
    expect(evaluateEnhancedTableFormula('=COUNT(ABOVE)', rows, 3, 2)).toBe('2');
  });

  test('evaluateAllTableFormulasInBlock recalculates all formula cells cleanly', () => {
    const tbl = createCustomGridTableBlock(4, 3, 1);
    tbl.tableRows = [
      { id: 'r0', cells: ['Subject', 'Max', 'Obtained'] },
      { id: 'r1', cells: ['English', '50', '45'] },
      { id: 'r2', cells: ['Hindi', '50', '40'] },
      { id: 'r3', cells: ['Total', '=SUM(ABOVE)', '=SUM(ABOVE)'] },
    ];
    const { block, evaluatedCount } = evaluateAllTableFormulasInBlock(tbl);
    expect(evaluatedCount).toBe(2);
    expect(block.tableRows?.[3].cells[1]).toBe('100');
    expect(block.tableRows?.[3].cells[2]).toBe('85');
  });

  test('applyGradingLegendPreset and createGradingLegendBlock produce valid grading scales', () => {
    const base = createOfficialSvaReportCardTemplate();
    const updated = applyGradingLegendPreset(base, 'cbse-5-point-primary');
    expect(updated.page2.showGradingTable).toBe(true);
    expect(updated.page2.customGradingRows?.length).toBe(5);

    const legendBlock = createGradingLegendBlock(1, 'cbse-8-point');
    expect(legendBlock.tableRows?.length).toBe(2);
    expect(legendBlock.tableRows?.[0].cells.length).toBe(8);
    expect(legendBlock.tableRows?.[1].cells[0]).toBe('A1');
  });

  test('getSoftPerformanceHighlight returns subtle emerald for distinction and soft amber for attention', () => {
    expect(getSoftPerformanceHighlight({ grade: 'A1', enabled: false })).toBeNull();
    expect(getSoftPerformanceHighlight({ grade: 'A1', enabled: true })?.tier).toBe('distinction');
    expect(getSoftPerformanceHighlight({ percentage: 93, enabled: true })?.bgHex).toBe('#ECFDF5');
    expect(getSoftPerformanceHighlight({ grade: 'E', enabled: true })?.tier).toBe('attention');
    expect(getSoftPerformanceHighlight({ percentage: 32, enabled: true })?.bgHex).toBe('#FFFBEB');
    expect(getSoftPerformanceHighlight({ grade: 'B1', percentage: 76, enabled: true })).toBeNull();
  });
});
