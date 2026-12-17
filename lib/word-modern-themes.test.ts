import { describe, expect, test } from 'bun:test';
import {
  createOfficialSvaReportCardTemplate,
  createCustomGridTableBlock,
  type WordCustomElementBlock,
} from './report-card-template';
import {
  applyBorderPresetToTableBlock,
  applyCellStylingToRange,
  applyEditorialFontPairing,
  applyModernSoftAccentTheme,
  EDITORIAL_FONT_PAIRINGS,
  mergeSelectedTableCellsInBlock,
  MODERN_SOFT_ACCENT_THEMES,
  SOFT_CELL_SHADING_SWATCHES,
  splitSelectedTableCellInBlock,
} from './word-modern-themes';

describe('Phase 9: Modern Soft-Accent Theme Engine', () => {
  test('exposes 6 curated soft-accent palettes with high-contrast metadata', () => {
    expect(MODERN_SOFT_ACCENT_THEMES.length).toBe(6);
    for (const theme of MODERN_SOFT_ACCENT_THEMES) {
      expect(theme.accentHex).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(theme.headerWashHex).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(theme.borderHex).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
  });

  test('applyModernSoftAccentTheme tints headers, tables, zebra stripes, and custom blocks cleanly', () => {
    const base = createOfficialSvaReportCardTemplate();
    const customTable = createCustomGridTableBlock(3, 3, 1);
    const withCustom = {
      ...base,
      customBlocks: [customTable],
    };

    const themed = applyModernSoftAccentTheme(withCustom, 'sage-emerald');
    expect(themed.typography.schoolNameColor).toBe('#0F766E');
    expect(themed.studentTable.headerShading).toBe('#F0FDFA');
    expect(themed.subjectsTable.headerShading).toBe('#F0FDFA');
    expect(themed.subjectsTable.zebraStripeColor).toBe('#F8FAFC');
    expect(themed.summaryAndRemarks.summaryShading).toBe('#F0FDFA');
    expect(themed.pageSetup.pageBackgroundTint).toBe('#FFFFFF');

    const updatedTable = themed.customBlocks?.[0];
    expect(updatedTable?.tableHeaderShading).toBe('#F0FDFA');
    expect(updatedTable?.tableHeaderTextColor).toBe('#134E4A');
    expect(updatedTable?.borderColor).toBe('#CBD5E1');
    expect(updatedTable?.tableRows?.length).toBe(3);
  });
});

describe('Phase 10: Editorial Typography Pairings', () => {
  test('exposes 6 editorial font pairings avoiding generic defaults', () => {
    expect(EDITORIAL_FONT_PAIRINGS.length).toBe(6);
    for (const p of EDITORIAL_FONT_PAIRINGS) {
      expect(p.displayFont.toLowerCase()).not.toBe('inter');
      expect(p.bodyFont.toLowerCase()).not.toBe('roboto');
    }
  });

  test('applyEditorialFontPairing injects Google WebFonts idempotently and updates typography', () => {
    const base = createOfficialSvaReportCardTemplate();
    const first = applyEditorialFontPairing(base, 'modern-academic');
    expect(first.typography.schoolNameFont).toBe('Plus Jakarta Sans');
    expect(first.typography.bodyFont).toBe('DM Sans');
    expect(
      first.customFonts?.some((f) => f.familyName === 'Plus Jakarta Sans' && f.sourceType === 'google')
    ).toBe(true);
    expect(
      first.customFonts?.some((f) => f.familyName === 'DM Sans' && f.sourceType === 'google')
    ).toBe(true);

    const fontCountAfterFirst = first.customFonts?.length || 0;
    const second = applyEditorialFontPairing(first, 'modern-academic');
    expect(second.customFonts?.length).toBe(fontCountAfterFirst);
  });
});

describe('Phases 6–8: Pro Table Borders, Soft Shading, Alignment & Merge/Split', () => {
  const makeTable = (): WordCustomElementBlock => createCustomGridTableBlock(3, 3, 1);

  test('applyBorderPresetToTableBlock configures modern-horizontal, header-accent, outer-frame & none', () => {
    const tbl = makeTable();

    const horiz = applyBorderPresetToTableBlock(tbl, 'modern-horizontal');
    expect(horiz.borderStyle).toBe('none');
    expect(horiz.tableCellMeta?.['0:0']?.borders?.top?.style).toBe('solid');
    expect(horiz.tableCellMeta?.['0:0']?.borders?.left?.style).toBe('none');
    expect(horiz.tableCellMeta?.['1:1']?.borders?.bottom?.style).toBe('solid');

    const accent = applyBorderPresetToTableBlock(tbl, 'header-accent', '#0F766E');
    expect(accent.tableCellMeta?.['0:1']?.borders?.bottom?.widthPx).toBe(2);
    expect(accent.tableCellMeta?.['0:1']?.borders?.bottom?.color).toBe('#0F766E');
    expect(accent.tableCellMeta?.['1:1']?.borders?.bottom?.widthPx).toBe(1);

    const outer = applyBorderPresetToTableBlock(tbl, 'outer-frame');
    expect(outer.tableCellMeta?.['0:0']?.borders?.top?.style).toBe('solid');
    expect(outer.tableCellMeta?.['0:0']?.borders?.left?.style).toBe('solid');
    expect(outer.tableCellMeta?.['1:1']?.borders?.top?.style).toBe('none');
    expect(outer.tableCellMeta?.['2:2']?.borders?.bottom?.style).toBe('solid');
    expect(outer.tableCellMeta?.['2:2']?.borders?.right?.style).toBe('solid');

    const borderless = applyBorderPresetToTableBlock(tbl, 'none');
    expect(borderless.borderStyle).toBe('none');
    expect(borderless.tableCellMeta?.['0:0']?.borders?.bottom?.style).toBe('none');
  });

  test('applyCellStylingToRange applies soft shading swatches and 9-point alignment across range', () => {
    const tbl = makeTable();
    const indigoSwatch = SOFT_CELL_SHADING_SWATCHES.find((s) => s.label === 'Soft Indigo')!;
    const styled = applyCellStylingToRange(
      tbl,
      { blockId: tbl.id, startRow: 0, startCol: 0, endRow: 1, endCol: 1 },
      {
        bgColor: indigoSwatch.bgHex,
        textColor: indigoSwatch.textHex,
        hAlign: 'center',
        vAlign: 'middle',
      }
    );

    expect(styled.cellStyles?.['0:0']?.bgColor).toBe('#EEF2FF');
    expect(styled.cellStyles?.['0:0']?.textColor).toBe('#1E1B4B');
    expect(styled.cellStyles?.['1:1']?.align).toBe('center');
    expect(styled.tableCellMeta?.['1:1']?.vAlign).toBe('middle');
    expect(styled.cellStyles?.['2:2']).toBeUndefined();
  });

  test('mergeSelectedTableCellsInBlock and splitSelectedTableCellInBlock round-trip cleanly', () => {
    const tbl = makeTable();
    const merged = mergeSelectedTableCellsInBlock(tbl, {
      blockId: tbl.id,
      startRow: 0,
      startCol: 0,
      endRow: 0,
      endCol: 2,
    });
    expect(merged.tableCellMeta?.['0:0']?.colSpan).toBe(3);
    expect(merged.tableCellMeta?.['0:0']?.rowSpan).toBe(1);
    expect(merged.tableCellMeta?.['0:1']?.mergedInto).toBe('0:0');
    expect(merged.tableCellMeta?.['0:2']?.mergedInto).toBe('0:0');

    const split = splitSelectedTableCellInBlock(merged, 0, 0);
    expect(split.tableCellMeta?.['0:0']?.colSpan).toBeUndefined();
    expect(split.tableCellMeta?.['0:1']?.mergedInto).toBeUndefined();
    expect(split.tableCellMeta?.['0:2']?.mergedInto).toBeUndefined();
  });
});
