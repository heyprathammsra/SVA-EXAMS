import { describe, expect, test } from 'bun:test';
import {
  addDocumentPage,
  alignOrDistributeBlocks,
  applyTableRangeBorders,
  applyTableRangeVAlign,
  CANVA_GRADIENT_PRESETS,
  CANVA_PHOTO_MASKS,
  CANVA_VECTOR_GRAPHICS,
  computeMagneticSnap,
  createCurvedTextBlock,
  createVectorGraphicBlock,
  deleteDocumentPage,
  duplicateDocumentPage,
  expandSelectionWithGroups,
  findBlocksIntersectingMarquee,
  getCanvaTextEffectStyle,
  getPhotoMaskCss,
  groupSelectedBlocks,
  mergeTableCellRange,
  reorderDocumentPage,
  resolveMailMergeRichHtml,
  sanitizeRichHtml,
  splitTableCell,
  stripRichHtmlToPlainText,
  toggleTableCellDiagonalSplit,
  ungroupSelectedBlocks,
} from './studio-pro-engine';
import {
  createCustomGridTableBlock,
  createOfficialSvaReportCardTemplate,
  sanitizeReportCardTemplate,
} from './report-card-template';

describe('Studio Pro Engine — Rich HTML Sanitizer & Mail-Merge Resolver', () => {
  test('sanitizeRichHtml strips XSS vectors while keeping MS Word inline formatting', () => {
    const dirty =
      '<p>Hello <strong>World</strong> <sub>2</sub> <sup>nd</sup> <span style="color:#1D4ED8" onclick="alert(1)">SVA</span><script>evil()</script><a href="javascript:alert(1)">Link</a></p>';
    const clean = sanitizeRichHtml(dirty);
    expect(clean).toContain('<strong>World</strong>');
    expect(clean).toContain('<sub>2</sub>');
    expect(clean).toContain('<sup>nd</sup>');
    expect(clean).toContain('color:#1D4ED8');
    expect(clean).not.toContain('<script>');
    expect(clean).not.toContain('onclick=');
    expect(clean).not.toContain('javascript:');
  });

  test('sanitizeRichHtml blocks nested script smuggling, svg/math, srcdoc, and unquoted script URLs', () => {
    const vectors = [
      '<p><scr<script>ipt>alert(1)</scr</script>ipt>Safe</p>',
      '<svg onload="alert(1)"><circle r="10"/></svg><p>Keep</p>',
      '<a href=javascript:alert(1)>Unquoted</a>',
      '<img src="data:image/svg+xml,<svg onload=alert(1)>" /><iframe srcdoc="<script>alert(1)</script>"></iframe>',
      '<div style="background:url(javascript:alert(1))">Styled</div>',
    ];
    for (const v of vectors) {
      const cleaned = sanitizeRichHtml(v);
      expect(cleaned.toLowerCase()).not.toContain('<script');
      expect(cleaned.toLowerCase()).not.toContain('<svg');
      expect(cleaned.toLowerCase()).not.toContain('onload=');
      expect(cleaned.toLowerCase()).not.toContain('srcdoc');
      expect(cleaned.toLowerCase()).not.toContain('javascript:');
      expect(cleaned.toLowerCase()).not.toContain('data:image/svg+xml');
    }
    expect(sanitizeRichHtml('<p>Safe <em>text</em></p>')).toBe('<p>Safe <em>text</em></p>');
  });

  test('stripRichHtmlToPlainText decodes entities and line breaks cleanly', () => {
    const html = '<p>Line 1 &amp; A</p><p>Line 2 &lt;B&gt;</p>';
    expect(stripRichHtmlToPlainText(html)).toBe('Line 1 & A\nLine 2 <B>');
  });

  test('resolveMailMergeRichHtml resolves student tokens safely in merged and tags modes', () => {
    const html = '<p><strong>{{Student_Name}}</strong> — House: {{House}}</p>';
    const tokenMap = {
      '{{Student_Name}}': 'Aarav <Script> Sharma',
      '{{House}}': 'Sinhagad',
    };
    const merged = resolveMailMergeRichHtml(html, tokenMap, 'merged');
    expect(merged).toContain('Aarav &lt;Script&gt; Sharma');
    expect(merged).toContain('Sinhagad');
    expect(merged).not.toContain('<Script>');

    const tags = resolveMailMergeRichHtml(html, tokenMap, 'tags');
    expect(tags).toContain('data-mail-chip="true"');
    expect(tags).toContain('Student Name');
    expect(tags).toContain('House');
  });
});

describe('Studio Pro Engine — Canva Visual Catalogs & Effects', () => {
  test('catalogs expose full gradient, photo mask, and 25+ vector graphic libraries', () => {
    expect(CANVA_GRADIENT_PRESETS.length).toBeGreaterThanOrEqual(8);
    expect(CANVA_PHOTO_MASKS.length).toBeGreaterThanOrEqual(7);
    expect(CANVA_VECTOR_GRAPHICS.length).toBeGreaterThanOrEqual(24);
    for (const g of CANVA_VECTOR_GRAPHICS) {
      expect(g.svgBody.length).toBeGreaterThan(10);
      expect(g.viewBox.length).toBeGreaterThan(3);
    }
  });

  test('getCanvaTextEffectStyle and getPhotoMaskCss return valid CSS objects', () => {
    const neon = getCanvaTextEffectStyle('neon', '#3B82F6', '#1E3A8A');
    expect(typeof neon.textShadow).toBe('string');
    const hollow = getCanvaTextEffectStyle('hollow', '#1D4ED8', '#1E3A8A');
    expect(hollow.color).toBe('transparent');

    const archMask = getPhotoMaskCss('arch');
    expect(archMask.borderRadius).toBe('999px 999px 8px 8px');
    const starMask = getPhotoMaskCss('star');
    expect(starMask.clipPath).toContain('polygon(');
  });

  test('createCurvedTextBlock and createVectorGraphicBlock produce ready-to-render free blocks', () => {
    const curved = createCurvedTextBlock({ text: '{{School_Name}}', curveAngleDeg: 60 });
    expect(curved.curveAngleDeg).toBe(60);
    expect(curved.layoutMode).toBe('free');
    expect(curved.title).toBe('{{School_Name}}');

    const trophy = createVectorGraphicBlock('trophy', { xMm: 40, yMm: 50 });
    expect(trophy.vectorGraphicId).toBe('trophy');
    expect(trophy.xMm).toBe(40);
    expect(trophy.yMm).toBe(50);
  });
});

describe('Studio Pro Engine — Advanced MS Word Table Operations', () => {
  test('mergeTableCellRange, splitTableCell, diagonal split, per-edge borders, and vAlign work deterministically', () => {
    const table = createCustomGridTableBlock(3, 3, { title: 'Scholastic Matrix' });
    const range = { blockId: table.id, startRow: 0, startCol: 0, endRow: 1, endCol: 1 };

    const merged = mergeTableCellRange(table, range);
    expect(merged.tableCellMeta?.['0:0']?.rowSpan).toBe(2);
    expect(merged.tableCellMeta?.['0:0']?.colSpan).toBe(2);
    expect(merged.tableCellMeta?.['0:1']?.mergedInto).toBe('0:0');
    expect(merged.tableCellMeta?.['1:0']?.mergedInto).toBe('0:0');
    expect(merged.tableCellMeta?.['1:1']?.mergedInto).toBe('0:0');

    const split = splitTableCell(merged, 0, 0);
    expect(split.tableCellMeta?.['0:0']?.rowSpan).toBe(1);
    expect(split.tableCellMeta?.['0:0']?.colSpan).toBe(1);
    expect(split.tableCellMeta?.['1:1']?.mergedInto).toBeUndefined();

    const diagOn = toggleTableCellDiagonalSplit(split, 0, 0, {
      topRightLabel: 'TERM',
      bottomLeftLabel: 'SUBJECT',
      lineColor: '#1E293B',
    });
    expect(diagOn.tableCellMeta?.['0:0']?.diagonalSplit?.topRightLabel).toBe('TERM');
    expect(diagOn.tableCellMeta?.['0:0']?.diagonalSplit?.bottomLeftLabel).toBe('SUBJECT');

    const diagOff = toggleTableCellDiagonalSplit(diagOn, 0, 0);
    expect(diagOff.tableCellMeta?.['0:0']?.diagonalSplit).toBeUndefined();

    const bordered = applyTableRangeBorders(diagOff, range, 'outside', {
      style: 'solid',
      widthPx: 2,
      color: '#1D4ED8',
    });
    expect(bordered.tableCellMeta?.['0:0']?.borders?.top?.widthPx).toBe(2);
    expect(bordered.tableCellMeta?.['0:0']?.borders?.left?.color).toBe('#1D4ED8');
    expect(bordered.tableCellMeta?.['1:1']?.borders?.bottom?.widthPx).toBe(2);
    expect(bordered.tableCellMeta?.['1:1']?.borders?.right?.color).toBe('#1D4ED8');

    const aligned = applyTableRangeVAlign(bordered, range, 'middle');
    expect(aligned.tableCellMeta?.['0:0']?.vAlign).toBe('middle');
    expect(aligned.tableCellMeta?.['1:1']?.vAlign).toBe('middle');
  });
});

describe('Studio Pro Engine — Grouping, Alignment, Magnetic Snap & Multi-Page', () => {
  test('groupSelectedBlocks, expandSelectionWithGroups, and ungroupSelectedBlocks work together', () => {
    const b1 = createCurvedTextBlock({ text: 'A' });
    const b2 = createVectorGraphicBlock('star-5');
    const b3 = createVectorGraphicBlock('medal-gold');

    const { blocks: grouped, groupId } = groupSelectedBlocks([b1, b2, b3], [b1.id, b2.id], 'grp-test');
    expect(groupId).toBe('grp-test');
    expect(expandSelectionWithGroups(grouped, [b1.id]).sort()).toEqual([b1.id, b2.id].sort());
    expect(expandSelectionWithGroups(grouped, [b3.id])).toEqual([b3.id]);

    const ungrouped = ungroupSelectedBlocks(grouped, [b1.id]);
    expect(ungrouped.every((b) => !b.groupId)).toBe(true);
  });

  test('alignOrDistributeBlocks aligns left and distributes 3 blocks evenly', () => {
    const b1 = { ...createVectorGraphicBlock('star-5', { xMm: 15, yMm: 20 }), widthPercent: 20 };
    const b2 = { ...createVectorGraphicBlock('medal-gold', { xMm: 55, yMm: 40 }), widthPercent: 20 };
    const b3 = { ...createVectorGraphicBlock('crown', { xMm: 140, yMm: 60 }), widthPercent: 20 };
    const pageSetup = { paperSize: 'A4' as const, orientation: 'portrait' as const };

    const leftAligned = alignOrDistributeBlocks([b1, b2, b3], [b1.id, b2.id, b3.id], 'left', pageSetup);
    expect(leftAligned[0].xMm).toBe(15);
    expect(leftAligned[1].xMm).toBe(15);
    expect(leftAligned[2].xMm).toBe(15);

    const distributed = alignOrDistributeBlocks(
      [b1, b2, b3],
      [b1.id, b2.id, b3.id],
      'distribute-h',
      pageSetup
    );
    expect(distributed[0].xMm).toBe(15);
    expect(distributed[2].xMm).toBe(140);
    expect(distributed[1].xMm).toBe(77.5);
  });

  test('computeMagneticSnap snaps to page center and emits magenta alignment guides', () => {
    const pageSetup = {
      paperSize: 'A4' as const,
      orientation: 'portrait' as const,
      margins: { topMm: 10, rightMm: 12, bottomMm: 12, leftMm: 12 },
    };
    // A4 width is 210mm -> center is 105mm. Block width 40mm -> center at x=85mm.
    // Drag candidate at x=86.2mm should snap to 85mm!
    const snap = computeMagneticSnap({
      draggingBlockId: 'blk-1',
      candidateXMm: 86.2,
      candidateYMm: 40,
      widthMm: 40,
      heightMm: 20,
      siblingBlocks: [],
      pageSetup,
      thresholdMm: 2.5,
    });
    expect(snap.snappedXMm).toBe(85);
    expect(snap.guides.some((g) => g.axis === 'x' && g.positionMm === 105)).toBe(true);
  });

  test('addDocumentPage & deleteDocumentPage manage Page 3+ cleanly and round-trip via sanitizeReportCardTemplate', () => {
    let extra = addDocumentPage([], 'Certificate Page');
    extra = addDocumentPage(extra);
    expect(extra.length).toBe(2);
    expect(extra[0].pageNumber).toBe(3);
    expect(extra[1].pageNumber).toBe(4);

    const afterDel = deleteDocumentPage(extra, 3);
    expect(afterDel.length).toBe(1);
    expect(afterDel[0].pageNumber).toBe(3);

    const base = createOfficialSvaReportCardTemplate('official-sa');
    const curved = createCurvedTextBlock({ text: '{{School_Name}}', curveAngleDeg: 55 });
    curved.richHtml = '<p><strong>Merit</strong> <sup>1st</sup></p>';
    curved.backgroundGradient = CANVA_GRADIENT_PRESETS[0].css;
    curved.groupId = 'grp-1';
    curved.columnsCount = 2;

    const sanitized = sanitizeReportCardTemplate({
      ...base,
      pageSetup: {
        ...base.pageSetup,
        pageBorderPreset: 'certificate-gold',
        pageBackgroundGradient: CANVA_GRADIENT_PRESETS[7].css,
        columnsCount: 2,
        tabStopsMm: [30, 85, 140],
        extraPages: extra,
      },
      customBlocks: [curved],
    });

    expect(sanitized.pageSetup.pageBorderPreset).toBe('certificate-gold');
    expect(sanitized.pageSetup.columnsCount).toBe(2);
    expect(sanitized.pageSetup.tabStopsMm).toEqual([30, 85, 140]);
    expect(sanitized.pageSetup.extraPages?.length).toBe(2);
    expect(sanitized.customBlocks?.[0]?.curveAngleDeg).toBe(55);
    expect(sanitized.customBlocks?.[0]?.richHtml).toContain('<strong>Merit</strong>');
    expect(sanitized.customBlocks?.[0]?.groupId).toBe('grp-1');
    expect(sanitized.customBlocks?.[0]?.columnsCount).toBe(2);
  });

  test('findBlocksIntersectingMarquee selects intersecting blocks, expands groups, ignores tiny clicks, and filters by targetPage', () => {
    const pageSetup = { paperSize: 'A4' as const, orientation: 'portrait' as const };
    const b1 = { ...createVectorGraphicBlock('star-5', { xMm: 20, yMm: 20 }), widthPercent: 15, page: 1 as const };
    const b2 = { ...createVectorGraphicBlock('medal-gold', { xMm: 60, yMm: 25 }), widthPercent: 15, page: 1 as const, groupId: 'grp-pair' };
    const b3 = { ...createVectorGraphicBlock('crown', { xMm: 145, yMm: 140 }), widthPercent: 15, page: 1 as const, groupId: 'grp-pair' };
    const b4 = { ...createVectorGraphicBlock('trophy', { xMm: 150, yMm: 200 }), widthPercent: 15, page: 1 as const };
    const bPage2 = { ...createVectorGraphicBlock('badge-ribbon', { xMm: 22, yMm: 22 }), widthPercent: 15, page: 2 as const, pageNumber: 2 };
    const all = [b1, b2, b3, b4, bPage2];

    // Tiny click (<2mm) returns empty
    expect(
      findBlocksIntersectingMarquee(all, { x1: 25, y1: 25, x2: 26, y2: 26 }, pageSetup, 1)
    ).toEqual([]);

    // Marquee over b1 only -> returns [b1.id], excludes bPage2 on page 2
    expect(
      findBlocksIntersectingMarquee(all, { x1: 15, y1: 15, x2: 45, y2: 45 }, pageSetup, 1)
    ).toEqual([b1.id]);

    // Marquee over b1 & b2 -> expands grp-pair to include b3, still excludes b4 & bPage2
    const hitWithGroup = findBlocksIntersectingMarquee(
      all,
      { x1: 15, y1: 15, x2: 75, y2: 55 },
      pageSetup,
      1
    );
    expect(hitWithGroup.sort()).toEqual([b1.id, b2.id, b3.id].sort());

    // Target page 2 only returns bPage2
    expect(
      findBlocksIntersectingMarquee(all, { x1: 15, y1: 15, x2: 45, y2: 45 }, pageSetup, 2)
    ).toEqual([bPage2.id]);
  });

  test('duplicateDocumentPage and reorderDocumentPage preserve blocks and page numbers cleanly', () => {
    let pages = addDocumentPage([], 'Certificate Page');
    pages = addDocumentPage(pages, 'Co-Scholastic Page');
    const blkP3 = { ...createVectorGraphicBlock('trophy'), pageNumber: 3 };
    const blkP4 = { ...createVectorGraphicBlock('crown'), pageNumber: 4 };

    const dup = duplicateDocumentPage(pages, [blkP3, blkP4], 3);
    expect(dup.extraPages.length).toBe(3);
    expect(dup.extraPages.map((p) => p.pageNumber)).toEqual([3, 4, 5]);
    expect(dup.extraPages[1].label).toContain('Certificate Page');
    // Original blkP4 shifted to page 5, cloned blkP3 placed on page 4
    expect(dup.customBlocks.filter((b) => b.pageNumber === 3).length).toBe(1);
    expect(dup.customBlocks.filter((b) => b.pageNumber === 4).length).toBe(1);
    expect(dup.customBlocks.filter((b) => b.pageNumber === 5).length).toBe(1);

    const swapped = reorderDocumentPage(dup.extraPages, dup.customBlocks, 3, 'down');
    expect(swapped.extraPages[0].label).toContain('(Copy)');
    expect(swapped.extraPages[1].label).toBe('Certificate Page');
    expect(swapped.customBlocks.find((b) => b.id === blkP3.id)?.pageNumber).toBe(4);
  });

  test('sanitizeReportCardTemplate preserves sanitized headerRichHtml, footerRichHtml, and showPageNumbers', () => {
    const base = createOfficialSvaReportCardTemplate('official-sa');
    const cleaned = sanitizeReportCardTemplate({
      ...base,
      pageSetup: {
        ...base.pageSetup,
        headerText: 'Saraswati Vidya Academy',
        headerRichHtml: '<p><strong>Saraswati Vidya Academy</strong><script>bad()</script></p>',
        footerText: 'Session 2026-27',
        footerRichHtml: '<p><em>Session 2026-27</em> · {{Student_Name}}</p>',
        showPageNumbers: true,
      },
    });
    expect(cleaned.pageSetup.headerRichHtml).toContain('<strong>Saraswati Vidya Academy</strong>');
    expect(cleaned.pageSetup.headerRichHtml).not.toContain('<script>');
    expect(cleaned.pageSetup.footerRichHtml).toContain('<em>Session 2026-27</em>');
    expect(cleaned.pageSetup.showPageNumbers).toBe(true);
  });
});
